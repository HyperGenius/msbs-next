"""武器インスタンス管理サービス."""

import math
import re
import uuid
from datetime import UTC, datetime

from fastapi import HTTPException
from sqlmodel import Session, and_, col, select

from app.core.gamedata import get_weapon_listing_by_id
from app.models.models import (
    ALL_PART_NAMES,
    BlueprintTargetType,
    MasterBlueprint,
    MasterBlueprintSettings,
    MasterWeapon,
    MasterWeaponCreate,
    MasterWeaponUpdate,
    MobileSuit,
    Pilot,
    PlayerWeapon,
    Weapon,
    WeaponCustomStats,
    resolve_weapon_slot_count,
)
from app.services.blueprint_service import BlueprintService, purchase_denial_message
from app.services.engineering_service import EngineeringService
from app.services.technology_service import TechnologyService


def _master_weapon_to_dict(
    record: MasterWeapon, blueprint: MasterBlueprintSettings
) -> dict:
    return {
        "id": record.id,
        "name": record.name,
        "price": record.price,
        "description": record.description,
        "flavor_text": record.flavor_text,
        "weapon": record.weapon,
        "blueprint": blueprint.model_dump(),
    }


def validate_aim_distribution(aim_distribution: dict[str, float]) -> None:
    """武器の狙う部位配分を検証する.

    欠損部位に配分が残っていてもエラーにしない。命中部位の決定時に除外されるため。

    Args:
        aim_distribution: 部位名→配分割合の辞書。合計 1.0 を許容誤差 0.01 で要求する。

    Raises:
        ValueError: 部位名が ALL_PART_NAMES に無い、負の値がある、または合計が 1.0 でない場合
    """
    invalid_keys = sorted(set(aim_distribution) - set(ALL_PART_NAMES))
    if invalid_keys:
        raise ValueError(f"不正な部位名です: {invalid_keys}")
    if any(v < 0 for v in aim_distribution.values()):
        raise ValueError("配分の値は0以上で指定してください")
    total = sum(aim_distribution.values())
    if not math.isclose(total, 1.0, abs_tol=0.01):
        raise ValueError(
            f"配分の合計は100%にしてください（現在の合計: {total * 100:.1f}%）"
        )


class WeaponService:
    """武器インスタンスを操作するサービス."""

    @staticmethod
    def apply_effective_spec(base_snapshot: dict, custom_stats: dict | None) -> Weapon:
        """base_snapshot に custom_stats の強化・改造差分をマージした実効スペックを計算する.

        custom_stats にキーが欠損している場合は WeaponCustomStats のデフォルト
        （0 / 未変更）として扱うため、既存の空 `{}` の行も安全にマージできる。
        `player_weapons.custom_stats` カラムは nullable のため、DB上で `None` の
        行が存在しうる（`None` も空 `{}` と同等に扱う）。

        Args:
            base_snapshot: 武器マスターに追従する Weapon スペック
            custom_stats: 強化・改造による差分（PlayerWeapon.custom_stats）。None可

        Returns:
            Weapon: base_snapshot + custom_stats をマージした実効スペック
        """
        diff = WeaponCustomStats(**(custom_stats or {}))
        merged = dict(base_snapshot)
        merged["power"] = merged.get("power", 0) + diff.power_bonus
        merged["accuracy"] = merged.get("accuracy", 0.0) + diff.accuracy_bonus
        if diff.aim_distribution is not None:
            merged["aim_distribution"] = diff.aim_distribution
        return Weapon(**merged)

    @staticmethod
    def build_slot_weapon(
        mobile_suit: MobileSuit, player_weapon: PlayerWeapon
    ) -> Weapon:
        """MobileSuit.weapons のスロットに書く武器スペックを作る.

        実効スペックに、機体強化の加算値（weapon_power_bonus）を足す。
        """
        weapon = WeaponService.apply_effective_spec(
            player_weapon.base_snapshot, player_weapon.custom_stats
        )
        weapon.power = EngineeringService.add_weapon_power_bonus(
            weapon.power, mobile_suit.weapon_power_bonus or 0
        )
        return weapon

    @staticmethod
    def resync_mobile_suit_weapons(session: Session, mobile_suit: MobileSuit) -> None:
        """装備中の全 PlayerWeapon の実効スペックで MobileSuit.weapons を再同期する.

        装備中の武器を改造（custom_stats 更新）しても、equip_weapon 実行時の
        dual-write のみでは MobileSuit.weapons に改造差分が反映されない。
        バトル開始前など、実効値の反映が必要なタイミングで呼び出すことで
        再装備なしに改造差分をバトルエンジンへ反映できる（Issue #411）。

        Args:
            session: データベースセッション
            mobile_suit: 再同期対象の機体（呼び出し元で add/commit すること）
        """
        equipped_stmt = select(PlayerWeapon).where(
            PlayerWeapon.equipped_ms_id == mobile_suit.id
        )
        equipped_weapons = session.exec(equipped_stmt).all()
        if not equipped_weapons:
            return

        new_weapons = list(mobile_suit.weapons or [])
        for pw in equipped_weapons:
            if pw.equipped_slot is None or pw.equipped_slot >= len(new_weapons):
                continue
            new_weapons[pw.equipped_slot] = WeaponService.build_slot_weapon(
                mobile_suit, pw
            )
        mobile_suit.weapons = new_weapons

    @staticmethod
    def purchase_weapon(session: Session, user_id: str, weapon_id: str) -> PlayerWeapon:
        """武器を購入して PlayerWeapon 行を INSERT する.

        Args:
            session: データベースセッション
            user_id: 購入者のユーザーID
            weapon_id: 購入する武器ID

        Returns:
            PlayerWeapon: 作成された武器インスタンス

        Raises:
            HTTPException: 武器が存在しない、パイロット情報がない、設計図が無い、所持金不足などのエラー
        """
        listing = get_weapon_listing_by_id(weapon_id)
        if not listing:
            raise HTTPException(status_code=404, detail="武器が見つかりません")

        statement = select(Pilot).where(Pilot.user_id == user_id)
        pilot = session.exec(statement).first()
        if not pilot:
            raise HTTPException(
                status_code=404, detail="パイロット情報が見つかりません"
            )

        unlock_state = BlueprintService.get_unlock_state(
            session, user_id, BlueprintTargetType.WEAPON, weapon_id
        )
        if not unlock_state.is_unlocked:
            raise HTTPException(
                status_code=403,
                detail=purchase_denial_message(unlock_state, "武器"),
            )

        if pilot.credits < listing["price"]:
            raise HTTPException(
                status_code=400,
                detail=f"所持金が不足しています。必要: {listing['price']} Credits, 所持: {pilot.credits} Credits",
            )

        # 所持金を減算
        pilot.credits -= listing["price"]

        # 後方互換性のため inventory も更新する
        if pilot.inventory is None:
            pilot.inventory = {}
        current_count = pilot.inventory.get(weapon_id, 0)
        pilot.inventory = {**pilot.inventory, weapon_id: current_count + 1}

        pilot.updated_at = datetime.now(UTC)

        # Weapon スペックスナップショットを取得
        weapon_obj: Weapon = listing["weapon"]
        base_snapshot = weapon_obj.model_dump()

        player_weapon = PlayerWeapon(
            user_id=user_id,
            master_weapon_id=weapon_id,
            base_snapshot=base_snapshot,
            custom_stats={},
        )

        session.add(pilot)
        session.add(player_weapon)
        session.commit()
        session.refresh(pilot)
        session.refresh(player_weapon)

        return player_weapon

    @staticmethod
    def _validate_equip_constraints(
        session: Session,
        mobile_suit: MobileSuit,
        player_weapon: PlayerWeapon,
        slot_index: int,
    ) -> None:
        """機体固有のスロット数・ビームジェネレータLvの制約を検証する.

        マスター機体（weapon_slot_count / beam_generator_lv）を name で引く。
        スロット数は resolve_weapon_slot_count() で解決する。

        Raises:
            HTTPException: スロット範囲外、装備順序不正、両手持ちの武器を右腕以外に
                装備しようとした場合、またはビームジェネレータLv不足の場合
        """
        from app.services.mobile_suit_service import MobileSuitService

        master = MobileSuitService.get_master_mobile_suit_map(
            session, [mobile_suit.name]
        ).get(mobile_suit.name)
        weapon_slot_count = resolve_weapon_slot_count(
            mobile_suit, master.weapon_slot_count if master else None
        )
        beam_generator_lv = master.beam_generator_lv if master else 0

        if slot_index >= weapon_slot_count:
            raise HTTPException(
                status_code=400,
                detail=f"スロットインデックスが範囲外です (有効: 0〜{weapon_slot_count - 1})",
            )

        # MobileSuit.weapons はスロット番号 = 配列インデックスで管理しているため、
        # 手前のスロットを飛ばした装備を許すと weapons[slot_index] の対応がずれる。
        current_weapon_count = len(mobile_suit.weapons or [])
        if slot_index > current_weapon_count:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"スロット{slot_index}を装備するには先にスロット"
                    f"0〜{slot_index - 1}を装備してください"
                ),
            )

        if slot_index > 0 and player_weapon.base_snapshot.get("is_two_handed", False):
            raise HTTPException(
                status_code=400, detail="両手持ちの武器は右腕にだけ装備できます"
            )

        weapon_type = player_weapon.base_snapshot.get("type", "PHYSICAL")
        required_beam_generator_lv = player_weapon.base_snapshot.get(
            "required_beam_generator_lv", 0
        )
        if weapon_type == "BEAM" and required_beam_generator_lv > beam_generator_lv:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"この武器の装備には beam_generator_lv "
                    f"{required_beam_generator_lv} が必要です"
                    f"（機体の beam_generator_lv は {beam_generator_lv}）"
                ),
            )

    @staticmethod
    def equip_weapon(
        session: Session,
        user_id: str,
        player_weapon_id: uuid.UUID,
        ms_id: uuid.UUID,
        slot_index: int,
    ) -> MobileSuit:
        """PlayerWeapon を指定機体のスロットに装備する.

        Args:
            session: データベースセッション
            user_id: 操作ユーザーID
            player_weapon_id: 装備する PlayerWeapon の UUID
            ms_id: 装備先機体の UUID
            slot_index: 装備スロット（機体の weapon_slot_count に応じて可変）

        Returns:
            MobileSuit: 更新された機体

        Raises:
            HTTPException: 権限エラー・未装備チェック・スロット検証などのエラー
        """
        if slot_index < 0:
            raise HTTPException(
                status_code=400,
                detail="スロットインデックスが範囲外です (有効: 0以上の整数)",
            )

        player_weapon = session.get(PlayerWeapon, player_weapon_id)
        if not player_weapon:
            raise HTTPException(
                status_code=404, detail="武器インスタンスが見つかりません"
            )

        if player_weapon.user_id != user_id:
            raise HTTPException(
                status_code=403, detail="この武器インスタンスへのアクセス権がありません"
            )

        # 既に別の機体に装備中の場合は 400
        if (
            player_weapon.equipped_ms_id is not None
            and player_weapon.equipped_ms_id != ms_id
        ):
            raise HTTPException(
                status_code=400, detail="この武器は別の機体に装備中です"
            )

        # 同スロットに既に別の PlayerWeapon が入っている場合は外す
        existing_stmt = (
            select(PlayerWeapon)
            .where(PlayerWeapon.equipped_ms_id == ms_id)
            .where(PlayerWeapon.equipped_slot == slot_index)
            .where(PlayerWeapon.id != player_weapon_id)
        )
        existing_pw = session.exec(existing_stmt).first()
        if existing_pw:
            existing_pw.equipped_ms_id = None
            existing_pw.equipped_slot = None
            session.add(existing_pw)

        mobile_suit = session.get(MobileSuit, ms_id)
        if not mobile_suit:
            raise HTTPException(status_code=404, detail="機体が見つかりません")

        if mobile_suit.user_id != user_id:
            raise HTTPException(
                status_code=403, detail="この機体を編集する権限がありません"
            )

        WeaponService._validate_equip_constraints(
            session, mobile_suit, player_weapon, slot_index
        )

        # PlayerWeapon を更新
        player_weapon.equipped_ms_id = ms_id
        player_weapon.equipped_slot = slot_index
        session.add(player_weapon)

        # 後方互換性のため MobileSuit.weapons も更新する
        weapon_obj = WeaponService.build_slot_weapon(mobile_suit, player_weapon)
        new_weapons = list(mobile_suit.weapons or [])
        if slot_index >= len(new_weapons):
            new_weapons.append(weapon_obj)
        else:
            new_weapons[slot_index] = weapon_obj
        mobile_suit.weapons = new_weapons

        session.add(mobile_suit)
        session.commit()
        session.refresh(mobile_suit)

        return mobile_suit

    @staticmethod
    def unequip_weapon(
        session: Session, user_id: str, player_weapon_id: uuid.UUID
    ) -> PlayerWeapon:
        """PlayerWeapon の装備を外す.

        Args:
            session: データベースセッション
            user_id: 操作ユーザーID
            player_weapon_id: 外す PlayerWeapon の UUID

        Returns:
            PlayerWeapon: 更新された武器インスタンス

        Raises:
            HTTPException: 権限エラーなど
        """
        player_weapon = session.get(PlayerWeapon, player_weapon_id)
        if not player_weapon:
            raise HTTPException(
                status_code=404, detail="武器インスタンスが見つかりません"
            )

        if player_weapon.user_id != user_id:
            raise HTTPException(
                status_code=403, detail="この武器インスタンスへのアクセス権がありません"
            )

        player_weapon.equipped_ms_id = None
        player_weapon.equipped_slot = None
        session.add(player_weapon)
        session.commit()
        session.refresh(player_weapon)

        return player_weapon

    @staticmethod
    def update_aim_distribution(
        session: Session,
        user_id: str,
        player_weapon_id: uuid.UUID,
        aim_distribution: dict[str, float],
    ) -> PlayerWeapon:
        """武器の狙う部位配分（ユーザー戦術設定）を更新する (Issue #505).

        power_bonus/accuracy_bonus の改造とは異なりクレジットを消費しない
        ユーザー戦術設定のため、無償・即時に変更できる。装備中の武器の場合は
        MobileSuit.weapons の実効スペックも合わせて再同期する。

        Args:
            session: データベースセッション
            user_id: 操作ユーザーID
            player_weapon_id: 対象 PlayerWeapon の UUID
            aim_distribution: 部位名→配分割合の辞書（合計1.0を要求）

        Returns:
            PlayerWeapon: 更新された武器インスタンス

        Raises:
            HTTPException: 権限エラー・不正な部位名・配分不正（負値/合計不一致）
        """
        try:
            validate_aim_distribution(aim_distribution)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e

        player_weapon = session.get(PlayerWeapon, player_weapon_id)
        if not player_weapon:
            raise HTTPException(
                status_code=404, detail="武器インスタンスが見つかりません"
            )
        if player_weapon.user_id != user_id:
            raise HTTPException(
                status_code=403, detail="この武器インスタンスへのアクセス権がありません"
            )

        player_weapon.custom_stats = {
            **(player_weapon.custom_stats or {}),
            "aim_distribution": aim_distribution,
        }
        session.add(player_weapon)

        if player_weapon.equipped_ms_id is not None:
            mobile_suit = session.get(MobileSuit, player_weapon.equipped_ms_id)
            if mobile_suit is not None:
                WeaponService.resync_mobile_suit_weapons(session, mobile_suit)
                session.add(mobile_suit)

        session.commit()
        session.refresh(player_weapon)

        return player_weapon

    @staticmethod
    def get_player_weapons(
        session: Session, user_id: str, unequipped_only: bool = False
    ) -> list[PlayerWeapon]:
        """ログインユーザーの所有武器インスタンス一覧を返す.

        Args:
            session: データベースセッション
            user_id: 操作ユーザーID
            unequipped_only: True の場合、未装備の武器のみ返す

        Returns:
            list[PlayerWeapon]: 所有武器インスタンス一覧
        """
        statement = select(PlayerWeapon).where(PlayerWeapon.user_id == user_id)
        if unequipped_only:
            statement = statement.where(PlayerWeapon.equipped_ms_id == None)  # noqa: E711
        results = session.exec(statement).all()
        return list(results)

    # --- マスター武器データ CRUD ---

    @staticmethod
    def get_master_weapons(session: Session) -> list[dict]:
        """マスター武器データを設計図設定付きで全件返す（生JSON辞書形式）."""
        rows = session.exec(
            select(MasterWeapon, MasterBlueprint).outerjoin(
                MasterBlueprint,
                and_(
                    col(MasterBlueprint.target_type)
                    == BlueprintTargetType.WEAPON.value,
                    col(MasterBlueprint.target_id) == col(MasterWeapon.id),
                ),
            )
        ).all()
        requirements = TechnologyService.requirements_by_blueprint(session)
        return [
            _master_weapon_to_dict(
                record,
                BlueprintService.settings_of(
                    blueprint,
                    record.price,
                    requirements.get(blueprint.id) if blueprint else None,
                ),
            )
            for record, blueprint in rows
        ]

    @staticmethod
    def create_master_weapon(session: Session, data: MasterWeaponCreate) -> dict:
        """マスター武器を新規追加してDBを永続化する.

        Args:
            session: DBセッション
            data: 新規武器データ

        Returns:
            dict: 追加された武器データ

        Raises:
            LookupError: id が重複している場合
            ValueError: id の形式が不正な場合
        """
        from app.core import gamedata as gd

        # id バリデーション: スネークケース英数字のみ
        if not re.fullmatch(r"[a-z0-9_]+", data.id):
            raise ValueError(
                f"Invalid id format: '{data.id}'. Only lowercase alphanumeric and underscore are allowed."
            )

        # 重複チェック
        existing = session.get(MasterWeapon, data.id)
        if existing is not None:
            raise LookupError(f"Weapon id '{data.id}' already exists.")

        weapon_dict = data.weapon.model_dump()

        record = MasterWeapon(
            id=data.id,
            name=data.name,
            price=data.price,
            description=data.description,
            flavor_text=data.flavor_text,
            weapon=weapon_dict,
        )
        session.add(record)
        blueprint = BlueprintService.save_master_blueprint_settings(
            session, BlueprintTargetType.WEAPON, data.id, data.price, data.blueprint
        )
        session.commit()

        # キャッシュを無効化
        gd._weapon_shop_listings_cache = None
        gd._cache_expires_at = None

        return _master_weapon_to_dict(
            record, BlueprintService.saved_settings(session, blueprint, record.price)
        )

    @staticmethod
    def update_master_weapon(
        session: Session, weapon_id: str, data: MasterWeaponUpdate
    ) -> dict | None:
        """既存マスター武器を更新してDBを永続化する.

        Args:
            session: DBセッション
            weapon_id: 更新対象の武器 ID
            data: 更新データ

        Returns:
            dict | None: 更新された武器データ。見つからない場合は None
        """
        from datetime import UTC, datetime

        from app.core import gamedata as gd

        record = session.get(MasterWeapon, weapon_id)
        if record is None:
            return None

        update_dict = data.model_dump(exclude_unset=True)
        update_dict.pop("blueprint", None)

        if "weapon" in update_dict and update_dict["weapon"] is not None:
            record.weapon = data.weapon.model_dump()  # type: ignore[union-attr]
            update_dict.pop("weapon")

        for key, value in update_dict.items():
            setattr(record, key, value)

        record.updated_at = datetime.now(UTC)
        session.add(record)
        # 換金額は価格に追従させない。運用者が明示的に決める値のため。
        blueprint = BlueprintService.save_master_blueprint_settings(
            session, BlueprintTargetType.WEAPON, weapon_id, record.price, data.blueprint
        )
        session.commit()

        # キャッシュを無効化
        gd._weapon_shop_listings_cache = None
        gd._cache_expires_at = None

        return _master_weapon_to_dict(
            record, BlueprintService.saved_settings(session, blueprint, record.price)
        )

    @staticmethod
    def delete_master_weapon(weapon_id: str, session: Session) -> bool:
        """マスター武器を削除してDBを永続化する.

        Args:
            weapon_id: 削除対象の武器 ID
            session: DBセッション（PlayerWeapon 参照チェック用）

        Returns:
            bool: 削除に成功した場合 True、対象が存在しない場合 False

        Raises:
            LookupError: player_weapons テーブルで参照されている場合
        """
        from app.core import gamedata as gd

        record = session.get(MasterWeapon, weapon_id)
        if record is None:
            return False

        # PlayerWeapon テーブルで master_weapon_id として参照されていないか確認
        existing_pw = session.exec(
            select(PlayerWeapon).where(PlayerWeapon.master_weapon_id == weapon_id)
        ).first()
        if existing_pw is not None:
            raise LookupError(
                f"Weapon '{weapon_id}' is referenced in player_weapons table. "
                "Remove all player weapon instances before deleting the master entry."
            )

        session.delete(record)
        BlueprintService.delete_master_blueprint(
            session, BlueprintTargetType.WEAPON, weapon_id
        )
        session.commit()

        # キャッシュを無効化
        gd._weapon_shop_listings_cache = None
        gd._cache_expires_at = None

        return True
