# backend/app/services/matching_service.py
"""マッチング処理を行うサービス."""

import random
import uuid
from datetime import UTC, datetime
from typing import Any, cast

from sqlmodel import Session, select

from app.core.gamedata import get_ace_pilots
from app.core.npc_data import (
    NPC_HEAT_HAWK_NAME,
    NPC_WEAPON_ID_PREFIX,
    PERSONALITY_TYPES,
    build_npc_tactics,
    generate_npc_pilot_name,
    npc_heat_hawk_melee_spec,
)
from app.engine.constants import MAX_WEAPON_SLOTS
from app.models.models import (
    BattleEntry,
    BattleRoom,
    MobileSuit,
    Pilot,
    Team,
    TeamMember,
    Vector3,
    Weapon,
)
from app.services.battle_room_service import BattleRoomService
from app.services.pilot_service import PilotService


def _coerce_suit_json_fields(suit: MobileSuit) -> None:
    """SQLite の JSON カラムが dict で返る場合に正しい型へ変換する."""
    if isinstance(suit.position, dict):
        suit.position = Vector3(**suit.position)
    if isinstance(suit.velocity, dict):
        suit.velocity = Vector3(**suit.velocity)
    if isinstance(suit.weapons, list):
        suit.weapons = [Weapon(**w) if isinstance(w, dict) else w for w in suit.weapons]
    suit.normalize_parts()


def build_npc_entry_snapshot(suit: MobileSuit, pilot: Pilot | None = None) -> dict:
    """NPC・エースのバトルエントリー用スナップショットを作る.

    プレイヤー機と違い、地形適正は機体マスターで上書きしない。

    Args:
        suit: 出撃する機体。JSON 列の型をその場で直す
        pilot: 永続化NPCのパイロット。エースは None

    Returns:
        `BattleEntry.mobile_suit_snapshot` に入れる辞書
    """
    _coerce_suit_json_fields(suit)
    snapshot = suit.model_dump()
    if pilot is not None:
        snapshot["npc_pilot_level"] = pilot.level
    return snapshot


def reset_npc_for_battle(suit: MobileSuit) -> None:
    """永続化NPCの機体を出撃前の状態（ランダムな初期位置・HP全快）に戻す."""
    suit.position = Vector3(
        x=random.uniform(-500, 500),
        y=random.uniform(-500, 500),
        z=random.uniform(0, 500),
    )
    suit.current_hp = suit.max_hp


class MatchingService:
    """マッチング処理サービス."""

    def __init__(
        self,
        session: Session,
        room_size: int = 50,
        ace_spawn_rate: float = 0.05,
        npc_persistence_rate: float = 0.5,
    ):
        """初期化.

        Args:
            session: データベースセッション
            room_size: 1ルームあたりの定員（デフォルト: 50機）
            ace_spawn_rate: エースパイロットの出現確率（デフォルト: 5%）
            npc_persistence_rate: 既存の永続化NPCを再利用する割合（デフォルト: 50%）
        """
        self.session = session
        self.room_size = room_size
        self.ace_spawn_rate = ace_spawn_rate
        self.npc_persistence_rate = npc_persistence_rate

    def create_rooms(self, now: datetime | None = None) -> list[BattleRoom]:
        """未処理のエントリーを取得し、ルームを作成する.

        Args:
            now: 延期の判定に使う現在時刻。省略時は実際の現在時刻

        Returns:
            作成されたルームのリスト
        """
        # ステータスが OPEN のルームを取得
        statement = select(BattleRoom).where(BattleRoom.status == "OPEN")
        open_rooms = self.session.exec(statement).all()

        if not open_rooms:
            print("マッチング対象のルームがありません")
            return []

        created_rooms = []

        for room in open_rooms:
            # このルームのエントリーを取得
            entry_statement = select(BattleEntry).where(BattleEntry.room_id == room.id)
            entries = list(self.session.exec(entry_statement).all())

            if room.mission_id is not None:
                if self._match_mission_room(room, entries):
                    created_rooms.append(room)
                continue

            if not entries:
                self._postpone_empty_room(room, now or datetime.now(UTC))
                continue

            print(f"ルーム {room.id}: {len(entries)} 件のエントリーを処理中...")

            # チームメンバーの検証: 同じルームに入っているチームメンバーは
            # 全員 PLAYER サイドに配置されることを保証する
            self._apply_team_grouping(entries)

            # 不足分をNPCで埋める
            player_entries = [e for e in entries if not e.is_npc]
            npc_count = max(0, self.room_size - len(entries))

            if npc_count > 0:
                print(f"  NPC {npc_count} 体を生成します")

                # エースパイロットの出現判定（1回のみ）
                # ace_spawned = False
                # ace_pilots マスターが空の場合は出現させない
                if (
                    random.random() < self.ace_spawn_rate
                    and (ace_suit := self._create_ace_pilot()) is not None
                ):
                    self.session.add(ace_suit)
                    self.session.flush()

                    npc_entry = BattleEntry(
                        user_id=None,
                        room_id=room.id,
                        mobile_suit_id=ace_suit.id,
                        mobile_suit_snapshot=build_npc_entry_snapshot(ace_suit),
                        is_npc=True,
                    )
                    self.session.add(npc_entry)
                    entries.append(npc_entry)
                    # ace_spawned = True
                    print(
                        f"  ★ エースパイロット出現: {ace_suit.pilot_name} ({ace_suit.name})"
                    )
                    npc_count -= 1

                # 既存の永続化NPCを一定割合で取得
                persist_count = round(npc_count * self.npc_persistence_rate)
                persistent_npcs = self.select_npcs_for_room(persist_count)
                # 実際に取得できた数に応じて新規生成数を調整
                new_count = npc_count - len(persistent_npcs)

                for npc_suit, npc_pilot in persistent_npcs:
                    reset_npc_for_battle(npc_suit)
                    self.session.add(npc_suit)
                    snapshot = build_npc_entry_snapshot(npc_suit, npc_pilot)

                    npc_entry = BattleEntry(
                        user_id=npc_pilot.user_id,
                        room_id=room.id,
                        mobile_suit_id=npc_suit.id,
                        mobile_suit_snapshot=snapshot,
                        is_npc=True,
                    )
                    self.session.add(npc_entry)
                    entries.append(npc_entry)
                    print(
                        f"  ♻ 既存NPC再利用: {npc_suit.pilot_name or npc_suit.name} (Lv.{npc_pilot.level})"
                    )

                # 残りは新規NPCで埋める
                entries.extend(self._fill_with_new_npcs(room, new_count))

                # ここまでの新規 BattleEntry（および永続化NPC側の更新分）をまとめて送信
                self.session.flush()

            # ルームのステータスを更新
            room.status = "WAITING"
            self.session.add(room)

            print(
                f"  ルーム {room.id} のマッチング完了: プレイヤー {len(player_entries)} 名 + NPC {npc_count} 体"
            )
            created_rooms.append(room)

        # 変更をコミット
        self.session.commit()

        print(f"\nマッチング完了: {len(created_rooms)} ルーム")
        return created_rooms

    def _postpone_empty_room(self, room: BattleRoom, now: datetime) -> None:
        """エントリーの無いバトルロイヤルのルームを、開催予定時刻を過ぎていれば次の開催へ延期する."""
        print(f"ルーム {room.id} にエントリーがありません")
        scheduled_at = room.scheduled_at
        # Ensure scheduled_at is timezone-aware for comparison
        if scheduled_at.tzinfo is None:
            scheduled_at = scheduled_at.replace(tzinfo=UTC)
        if scheduled_at <= now:
            # 元の予定時刻に1日を足すと、バッチが1回抜けたあとは過去のままになる。
            room.scheduled_at = BattleRoomService.next_scheduled_at(now)
            BattleRoomService.assign_theater(self.session, room)
            print(
                f"  エントリーがないため、スケジュールを延期しました: {room.scheduled_at}"
            )

    def _match_mission_room(self, room: BattleRoom, entries: list[BattleEntry]) -> bool:
        """作戦ルームを実行待ちにする。エントリーが無ければルームを消す.

        作戦ルームは NPC で埋めない。敵と友軍は実行時に作戦マスターから作る。
        専用ルームなので、エントリーが無くても延期しない（キャンセル時にも消している）。

        Returns:
            実行待ちにしたか。
        """
        if not entries:
            print(f"作戦ルーム {room.id} にエントリーがないため削除します")
            self.session.delete(room)
            return False
        room.status = "WAITING"
        self.session.add(room)
        print(
            f"作戦ルーム {room.id} (作戦ID: {room.mission_id}) のマッチング完了: "
            f"プレイヤー {len(entries)} 名"
        )
        return True

    def _fill_with_new_npcs(
        self, room: BattleRoom, new_count: int
    ) -> list[BattleEntry]:
        """新規NPC（機体・パイロット）を生成し、ルームのエントリーとして追加する.

        MobileSuit.id / Pilot.id は default_factory (uuid4) でPython側で即時採番される
        ため、IDを得るためのflushは不要。パイロット作成も1体ごとのcommitを避け、
        ループ内でadd()を積み上げる。ただし BattleEntry.mobile_suit_id は MobileSuit
        との relationship() を定義していないため、SQLAlchemyのflushはテーブル間の
        INSERT順序を保証しない（add()した順序通りにはならない）。MobileSuit/Pilotを
        先にflushしてDBへ反映してから BattleEntry を作成・addすることで、
        battle_entries_mobile_suit_id_fkey 違反を防ぐ（Issue #461）。

        Args:
            room: エントリー先のバトルルーム
            new_count: 新規生成するNPC数

        Returns:
            作成された BattleEntry のリスト
        """
        pilot_service = PilotService(self.session)
        new_npcs: list[tuple[MobileSuit, Pilot]] = []
        for _ in range(new_count):
            npc_suit = self._create_npc_mobile_suit()

            # 新規NPC用のパイロットレコードを作成（DBアクセスなし）
            pilot_name = npc_suit.pilot_name or npc_suit.name
            personality = npc_suit.personality or "AGGRESSIVE"
            npc_pilot = pilot_service.build_npc_pilot(pilot_name, personality)

            # 機体を NPC パイロットの user_id に紐付ける
            npc_suit.user_id = npc_pilot.user_id
            self.session.add(npc_suit)
            self.session.add(npc_pilot)
            new_npcs.append((npc_suit, npc_pilot))

        # BattleEntry を作成する前に MobileSuit/Pilot をDBへ反映する
        if new_npcs:
            self.session.flush()

        # pilots.active_mobile_suit_id も relationship() がなく INSERT 順序が保証されないため、
        # 機体の INSERT 後に設定する（次回 flush で UPDATE される）
        for npc_suit, npc_pilot in new_npcs:
            npc_pilot.active_mobile_suit_id = npc_suit.id

        new_entries: list[BattleEntry] = []
        for npc_suit, npc_pilot in new_npcs:
            snapshot = build_npc_entry_snapshot(npc_suit, npc_pilot)

            npc_entry = BattleEntry(
                user_id=npc_pilot.user_id,
                room_id=room.id,
                mobile_suit_id=npc_suit.id,
                mobile_suit_snapshot=snapshot,
                is_npc=True,
            )
            self.session.add(npc_entry)
            new_entries.append(npc_entry)

        return new_entries

    def select_npcs_for_room(self, count: int) -> list[tuple[MobileSuit, Pilot]]:
        """DBから既存の永続化NPCをランダムに選択する.

        選び方は `choose_npcs()` と同じ。出撃機体が未設定・無効だったNPCには、
        選んだ機体を出撃機体として保存する。

        Args:
            count: 取得するNPC数

        Returns:
            (MobileSuit, Pilot) のタプルのリスト
        """
        result = self.choose_npcs(count)
        for suit, pilot in result:
            if pilot.active_mobile_suit_id != suit.id:
                # 保存しておかないと ORDER BY なしの取得順に依存して出撃機体が毎回変わりうる
                pilot.active_mobile_suit_id = suit.id
                pilot.updated_at = datetime.now(UTC)
                self.session.add(pilot)
        return result

    def choose_npcs(self, count: int) -> list[tuple[MobileSuit, Pilot]]:
        """DBから既存の永続化NPCをランダムに選択する。DBには書き込まない.

        各NPCは `Pilot.active_mobile_suit_id` の機体で出撃する。未設定または
        所有機（side='ENEMY'）を指していない場合は所有機の先頭を使う。
        所有機が0機のNPCは選ばれない。

        Args:
            count: 取得するNPC数

        Returns:
            (MobileSuit, Pilot) のタプルのリスト。所有機の無いNPCを除くため count より少ないことがある
        """
        if count <= 0:
            return []

        # is_npc=True のパイロットを取得
        pilot_statement = select(Pilot).where(Pilot.is_npc == True)  # noqa: E712
        npc_pilots = list(self.session.exec(pilot_statement).all())

        if not npc_pilots:
            return []

        # ランダムにシャッフルして必要数を選択
        selected_pilots = random.sample(npc_pilots, min(count, len(npc_pilots)))

        # 選択したパイロット全員分の機体を1回のクエリで一括取得（N+1解消）
        user_ids = [pilot.user_id for pilot in selected_pilots]
        suit_statement = (
            select(MobileSuit)
            .where(MobileSuit.user_id.in_(user_ids))  # type: ignore[union-attr]
            .where(MobileSuit.side == "ENEMY")
        )
        suits = list(self.session.exec(suit_statement).all())

        suits_by_user_id: dict[str | None, list[MobileSuit]] = {}
        for suit in suits:
            suits_by_user_id.setdefault(suit.user_id, []).append(suit)

        result: list[tuple[MobileSuit, Pilot]] = []
        for pilot in selected_pilots:
            owned_suits = suits_by_user_id.get(pilot.user_id)
            if not owned_suits:
                continue
            active_suit = next(
                (s for s in owned_suits if s.id == pilot.active_mobile_suit_id),
                owned_suits[0],
            )
            result.append((active_suit, pilot))

        return result

    def _apply_team_grouping(self, entries: list[BattleEntry]) -> None:
        """チームメンバーのエントリーに対して味方グループ情報を付与する.

        同じチームに所属するプレイヤーのスナップショットに team_id を追加し、
        シミュレーション時に味方として扱えるようにする。

        Args:
            entries: ルーム内の全エントリーのリスト
        """
        player_user_ids = [e.user_id for e in entries if e.user_id and not e.is_npc]
        if not player_user_ids:
            return

        # アクティブなチームメンバーシップを取得
        memberships = list(
            self.session.exec(
                select(TeamMember)
                .join(Team)
                .where(
                    TeamMember.user_id.in_(player_user_ids),  # type: ignore[attr-defined]
                    Team.status != "DISBANDED",
                )
            ).all()
        )

        if not memberships:
            return

        # team_id → [user_id] のマッピングを構築
        team_map: dict[str, list[str]] = {}
        for m in memberships:
            tid = str(m.team_id)
            team_map.setdefault(tid, []).append(m.user_id)

        # エントリーのスナップショットに team_id を書き込む
        for entry in entries:
            if entry.is_npc or not entry.user_id:
                continue
            for tid, member_ids in team_map.items():
                if entry.user_id in member_ids and len(member_ids) >= 2:
                    snapshot = dict(entry.mobile_suit_snapshot)
                    snapshot["team_id"] = tid
                    snapshot["side"] = "PLAYER"
                    entry.mobile_suit_snapshot = snapshot
                    self.session.add(entry)
                    print(
                        f"  ★ チーム {tid[:8]}... メンバー {entry.user_id} を味方配置"
                    )

    def _create_npc_mobile_suit(self) -> MobileSuit:
        """NPCのモビルスーツを生成する.

        Returns:
            生成されたNPCのモビルスーツ
        """
        # ランダムなNPC名
        npc_names = [
            "Zaku II",
            "Gouf",
            "Dom",
            "Gelgoog",
            "Rick Dom",
            "Acguy",
            "Z'Gok",
            "Gyan",
        ]
        name = f"{random.choice(npc_names)} (NPC)"

        # ランダムな武器
        heat_hawk_range = random.randint(50, 150)
        weapons = [
            Weapon(
                id=f"{NPC_WEAPON_ID_PREFIX}{uuid.uuid4().hex[:8]}",
                name="Zaku Machine Gun",
                power=random.randint(80, 120),
                range=random.randint(350, 450),
                accuracy=random.randint(60, 75),
            ),
            Weapon(
                id=f"{NPC_WEAPON_ID_PREFIX}{uuid.uuid4().hex[:8]}",
                name=NPC_HEAT_HAWK_NAME,
                power=random.randint(120, 180),
                range=heat_hawk_range,
                accuracy=random.randint(75, 85),
                **npc_heat_hawk_melee_spec(heat_hawk_range),
            ),
        ]

        # ランダムなステータス
        max_hp = random.randint(600, 900)
        armor = random.randint(30, 70)
        mobility = random.uniform(0.8, 1.5)

        # ランダムな初期位置（1000m x 1000m x 500m の空間）
        position = Vector3(
            x=random.uniform(-500, 500),
            y=random.uniform(-500, 500),
            z=random.uniform(0, 500),
        )

        # ランダムな性格を付与
        personality = random.choice(PERSONALITY_TYPES)

        npc = MobileSuit(
            name=name,
            pilot_name=generate_npc_pilot_name(),
            max_hp=max_hp,
            current_hp=max_hp,
            armor=armor,
            mobility=mobility,
            position=position,
            weapons=random.sample(weapons, k=random.randint(1, 2)),
            weapon_slot_count=MAX_WEAPON_SLOTS,
            side="ENEMY",
            tactics=build_npc_tactics(personality),
            user_id=None,  # NPCはユーザーIDなし
            personality=personality,  # 性格を設定
        )

        return npc

    def _create_ace_pilot(self) -> MobileSuit | None:
        """エースパイロットのモビルスーツを生成する.

        Returns:
            生成されたエースパイロットのモビルスーツ。ace_pilots マスターが空の場合はNone
        """
        aces = get_ace_pilots()
        if not aces:
            return None
        return self.build_ace_mobile_suit(random.choice(aces))

    @staticmethod
    def build_ace_mobile_suit(
        ace_data: dict[str, Any], position: Vector3 | None = None
    ) -> MobileSuit:
        """エースパイロットのマスターデータから出撃するモビルスーツを作る.

        Args:
            ace_data: `get_ace_pilots()` が返す1件
            position: 初期位置。省略すると 1000m x 1000m x 500m の空間からランダムに決める

        Returns:
            DBには保存しないモビルスーツ
        """
        ms_data = cast(dict[str, Any], ace_data["mobile_suit"])

        if position is None:
            position = Vector3(
                x=random.uniform(-500, 500),
                y=random.uniform(-500, 500),
                z=random.uniform(0, 500),
            )

        # weaponsをWeaponオブジェクトに変換（辞書の場合）
        weapons_list = ms_data["weapons"]
        if weapons_list and isinstance(weapons_list[0], dict):
            weapons_list = [Weapon(**w) for w in weapons_list]

        ace = MobileSuit(
            name=ms_data["name"],
            max_hp=ms_data["max_hp"],
            current_hp=ms_data["max_hp"],
            armor=ms_data["armor"],
            mobility=ms_data["mobility"],
            sensor_range=ms_data["sensor_range"],
            beam_resistance=ms_data["beam_resistance"],
            physical_resistance=ms_data["physical_resistance"],
            max_en=ms_data.get("max_en", 1000),
            en_recovery=ms_data.get("en_recovery", 100),
            position=position,
            weapons=weapons_list,
            weapon_slot_count=ms_data.get("weapon_slot_count")
            or max(len(weapons_list), MAX_WEAPON_SLOTS),
            side="ENEMY",
            master_mobile_suit_id=ms_data.get("master_mobile_suit_id"),
            tactics=ms_data["tactics"],
            missing_parts=ms_data.get("missing_parts", []),
            user_id=None,
            personality=ace_data["personality"],
            is_ace=True,
            ace_id=ace_data["id"],
            pilot_name=ace_data["pilot_name"],
            bounty_exp=ace_data["bounty_exp"],
            bounty_credits=ace_data["bounty_credits"],
        )

        return ace
