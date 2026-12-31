"""管理者専用 API ルーター.

マスター機体データ・マスター武器データ・NPC(Pilot)データ・エースパイロット・
技術マスター・環境タイプ・戦域の CRUD エンドポイントと、
ドロップテーブルの取得・保存エンドポイント、プレイヤーのパイロットと所有機の
読み取り専用エンドポイントを提供する。
全エンドポイントは ADMIN_API_KEY ヘッダー (X-API-Key) による認証が必要。
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlmodel import Session

from app.core.auth import verify_admin_api_key
from app.db import get_session
from app.models.models import (
    DEFAULT_MAX_SPEED,
    AcePilotCreate,
    AcePilotEntry,
    AcePilotUpdate,
    AdminOwnedMobileSuitEntry,
    AdminPlayerPilotEntry,
    CombatSimulationRequest,
    CombatSimulationResponse,
    DropTableDetail,
    DropTableScopeSummary,
    DropTableUpdate,
    MasterBlueprintSettings,
    MasterEnvironmentCreate,
    MasterEnvironmentEntry,
    MasterEnvironmentUpdate,
    MasterMobileSuitCreate,
    MasterMobileSuitEntry,
    MasterMobileSuitSpec,
    MasterMobileSuitUpdate,
    MasterTechnologyCreate,
    MasterTechnologyEntry,
    MasterTechnologyUpdate,
    MasterTheaterCreate,
    MasterTheaterEntry,
    MasterTheaterUpdate,
    MasterWeaponCreate,
    MasterWeaponEntry,
    MasterWeaponSpec,
    MasterWeaponUpdate,
    MobileSuit,
    MobileSuitSyncChange,
    MobileSuitSyncResult,
    NpcMobileSuitCreate,
    NpcMobileSuitEntry,
    NpcMobileSuitUpdate,
    NpcPilotDetail,
    NpcPilotEntry,
    NpcPilotUpdate,
    Pilot,
    TheaterForecast,
    Weapon,
    resolve_weapon_slot_count,
)
from app.services.ace_pilot_service import AcePilotService
from app.services.combat_simulation_service import CombatSimulationService
from app.services.drop_service import DropScope
from app.services.drop_table_service import DropTableService
from app.services.mobile_suit_en_sync_service import (
    TARGET_NPC,
    TARGET_PLAYER,
    MobileSuitEnSyncReport,
    sync_mobile_suit_en,
)
from app.services.mobile_suit_service import MobileSuitService
from app.services.pilot_service import PilotService
from app.services.technology_service import TechnologyService
from app.services.theater_forecast_service import TheaterForecastService
from app.services.theater_service import TheaterConflictError, TheaterService
from app.services.weapon_service import WeaponService

router = APIRouter(
    prefix="/api/admin/mobile-suits",
    tags=["admin"],
    dependencies=[Depends(verify_admin_api_key)],
)

weapon_router = APIRouter(
    prefix="/api/admin/weapons",
    tags=["admin-weapons"],
    dependencies=[Depends(verify_admin_api_key)],
)

simulation_router = APIRouter(
    prefix="/api/admin",
    tags=["admin-simulation"],
    dependencies=[Depends(verify_admin_api_key)],
)

npc_router = APIRouter(
    prefix="/api/admin/npcs",
    tags=["admin-npcs"],
    dependencies=[Depends(verify_admin_api_key)],
)

player_router = APIRouter(
    prefix="/api/admin/players",
    tags=["admin-players"],
    dependencies=[Depends(verify_admin_api_key)],
)

ace_pilot_router = APIRouter(
    prefix="/api/admin/ace-pilots",
    tags=["admin-ace-pilots"],
    dependencies=[Depends(verify_admin_api_key)],
)

drop_table_router = APIRouter(
    prefix="/api/admin/drop-tables",
    tags=["admin-drop-tables"],
    dependencies=[Depends(verify_admin_api_key)],
)

technology_router = APIRouter(
    prefix="/api/admin/technologies",
    tags=["admin-technologies"],
    dependencies=[Depends(verify_admin_api_key)],
)

environment_router = APIRouter(
    prefix="/api/admin/environments",
    tags=["admin-environments"],
    dependencies=[Depends(verify_admin_api_key)],
)

theater_router = APIRouter(
    prefix="/api/admin/theaters",
    tags=["admin-theaters"],
    dependencies=[Depends(verify_admin_api_key)],
)

ROTATION_DEFAULT_DAYS = 14
ROTATION_MAX_DAYS = 28


def _raw_to_entry(raw: dict) -> MasterMobileSuitEntry:
    """生JSON辞書を MasterMobileSuitEntry モデルに変換する."""
    specs_raw = raw["specs"]
    weapons = [
        Weapon(**w) if isinstance(w, dict) else w for w in specs_raw.get("weapons", [])
    ]
    specs = MasterMobileSuitSpec(
        max_hp=specs_raw["max_hp"],
        armor=specs_raw["armor"],
        mobility=specs_raw["mobility"],
        sensor_range=specs_raw.get("sensor_range", 500.0),
        beam_resistance=specs_raw.get("beam_resistance", 0.0),
        physical_resistance=specs_raw.get("physical_resistance", 0.0),
        max_en=specs_raw.get("max_en", 1000),
        en_recovery=specs_raw.get("en_recovery", 100),
        melee_aptitude=specs_raw.get("melee_aptitude", 1.0),
        shooting_aptitude=specs_raw.get("shooting_aptitude", 1.0),
        accuracy_bonus=specs_raw.get("accuracy_bonus", 0.0),
        evasion_bonus=specs_raw.get("evasion_bonus", 0.0),
        acceleration_bonus=specs_raw.get("acceleration_bonus", 1.0),
        turning_bonus=specs_raw.get("turning_bonus", 1.0),
        max_speed=specs_raw.get("max_speed", DEFAULT_MAX_SPEED),
        weapons=weapons,
        missing_parts=specs_raw.get("missing_parts", []),
        terrain_adaptability=specs_raw.get("terrain_adaptability", {}),
    )
    return MasterMobileSuitEntry(
        id=raw["id"],
        name=raw["name"],
        name_ja=raw.get("name_ja", ""),
        model_number=raw.get("model_number", ""),
        price=raw["price"],
        faction=raw.get("faction", ""),
        description=raw["description"],
        weapon_slot_count=raw.get("weapon_slot_count", 1),
        beam_generator_lv=raw.get("beam_generator_lv", 0),
        flavor_text=raw.get("flavor_text"),
        is_trainer=raw.get("is_trainer", False),
        starter_faction=raw.get("starter_faction"),
        specs=specs,
        blueprint=MasterBlueprintSettings(**raw["blueprint"])
        if raw["blueprint"]
        else None,
    )


@router.get("", response_model=list[MasterMobileSuitEntry])
def list_master_mobile_suits(
    session: Session = Depends(get_session),
) -> list[MasterMobileSuitEntry]:
    """全マスター機体一覧を返す."""
    raw_list = MobileSuitService.get_master_mobile_suits(session)
    return [_raw_to_entry(r) for r in raw_list]


@router.post(
    "", response_model=MasterMobileSuitEntry, status_code=status.HTTP_201_CREATED
)
def create_master_mobile_suit(
    data: MasterMobileSuitCreate,
    session: Session = Depends(get_session),
) -> MasterMobileSuitEntry:
    """新規マスター機体を追加する.

    - 機体 id はスネークケース英数字のみ許可（例: rx_78_2）
    - weapons は最低1件必須
    - id が重複している場合は 409 を返す
    """
    try:
        result = MobileSuitService.create_master_mobile_suit(session, data)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e
    return _raw_to_entry(result)


@router.put("/{ms_id}", response_model=MasterMobileSuitEntry)
def update_master_mobile_suit(
    ms_id: str,
    data: MasterMobileSuitUpdate,
    session: Session = Depends(get_session),
) -> MasterMobileSuitEntry:
    """既存マスター機体を更新する.

    - weapons を更新する場合は最低1件必須
    """
    try:
        result = MobileSuitService.update_master_mobile_suit(session, ms_id, data)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e

    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Master mobile suit '{ms_id}' not found.",
        )
    return _raw_to_entry(result)


def _sync_changes(
    report: MobileSuitEnSyncReport, target: str
) -> list[MobileSuitSyncChange]:
    return [
        MobileSuitSyncChange(field=name, old=old, new=new, count=count)
        for (row_target, _, name, old, new), count in sorted(report.changes.items())
        if row_target == target
    ]


def _sync_owned_mobile_suits(
    session: Session, ms_id: str, include_npc: bool
) -> MobileSuitSyncResult:
    try:
        report = sync_mobile_suit_en(session, [ms_id], include_npc=include_npc)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Master mobile suit '{ms_id}' not found.",
        ) from e
    return MobileSuitSyncResult(
        changes=_sync_changes(report, TARGET_PLAYER),
        updated_count=report.updated_rows[TARGET_PLAYER],
        npc_changes=_sync_changes(report, TARGET_NPC),
        npc_updated_count=report.updated_rows[TARGET_NPC],
    )


@router.get("/{ms_id}/sync-preview", response_model=MobileSuitSyncResult)
def preview_mobile_suit_sync(
    ms_id: str,
    include_npc: bool = False,
    session: Session = Depends(get_session),
) -> MobileSuitSyncResult:
    """機体マスターの値を作成済みの機体へ反映したときの差分を返す. 書き込まない."""
    result = _sync_owned_mobile_suits(session, ms_id, include_npc)
    session.rollback()
    return result


@router.post("/{ms_id}/sync", response_model=MobileSuitSyncResult)
def apply_mobile_suit_sync(
    ms_id: str,
    include_npc: bool = False,
    session: Session = Depends(get_session),
) -> MobileSuitSyncResult:
    """機体マスターの EN・最高速度・索敵範囲を、作成済みの機体へ反映する.

    NPC 機は include_npc を指定したときだけ変える。エース機は変えない。
    """
    result = _sync_owned_mobile_suits(session, ms_id, include_npc)
    session.commit()
    return result


@router.delete("/{ms_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_master_mobile_suit(
    ms_id: str,
    session: Session = Depends(get_session),
) -> None:
    """マスター機体を削除する.

    - ショップ在庫（購入済み機体）に参照がある場合は 409 を返す
    """
    try:
        deleted = MobileSuitService.delete_master_mobile_suit(ms_id, session)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e

    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Master mobile suit '{ms_id}' not found.",
        )


# ===========================================================
# マスター武器データ CRUD エンドポイント
# ===========================================================


def _raw_weapon_to_entry(raw: dict) -> MasterWeaponEntry:
    """生JSON辞書を MasterWeaponEntry モデルに変換する."""
    weapon_raw = raw["weapon"]
    weapon = (
        MasterWeaponSpec(**weapon_raw) if isinstance(weapon_raw, dict) else weapon_raw
    )
    return MasterWeaponEntry(
        id=raw["id"],
        name=raw["name"],
        price=raw["price"],
        description=raw["description"],
        flavor_text=raw.get("flavor_text"),
        weapon=weapon,
        blueprint=MasterBlueprintSettings(**raw["blueprint"]),
    )


@weapon_router.get("", response_model=list[MasterWeaponEntry])
def list_master_weapons(
    session: Session = Depends(get_session),
) -> list[MasterWeaponEntry]:
    """全マスター武器一覧を返す."""
    raw_list = WeaponService.get_master_weapons(session)
    return [_raw_weapon_to_entry(r) for r in raw_list]


@weapon_router.post(
    "", response_model=MasterWeaponEntry, status_code=status.HTTP_201_CREATED
)
def create_master_weapon(
    data: MasterWeaponCreate,
    session: Session = Depends(get_session),
) -> MasterWeaponEntry:
    """新規マスター武器を追加する.

    - 武器 id はスネークケース英数字のみ許可（例: beam_rifle）
    - id が重複している場合は 409 を返す
    """
    try:
        result = WeaponService.create_master_weapon(session, data)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e
    return _raw_weapon_to_entry(result)


@weapon_router.put("/{weapon_id}", response_model=MasterWeaponEntry)
def update_master_weapon(
    weapon_id: str,
    data: MasterWeaponUpdate,
    session: Session = Depends(get_session),
) -> MasterWeaponEntry:
    """既存マスター武器を更新する.

    - 設計図の必要な技術Lvが不正な場合は 422 を返す
    """
    try:
        result = WeaponService.update_master_weapon(session, weapon_id, data)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e

    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Master weapon '{weapon_id}' not found.",
        )
    return _raw_weapon_to_entry(result)


@weapon_router.delete("/{weapon_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_master_weapon(
    weapon_id: str,
    session: Session = Depends(get_session),
) -> None:
    """マスター武器を削除する.

    - player_weapons テーブルで master_weapon_id として参照されている場合は 409 を返す
    """
    try:
        deleted = WeaponService.delete_master_weapon(weapon_id, session)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e

    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Master weapon '{weapon_id}' not found.",
        )


# ===========================================================
# 1対1 攻撃シミュレーション エンドポイント (Issue #381)
# ===========================================================


@simulation_router.post("/simulate-combat", response_model=CombatSimulationResponse)
def simulate_combat(data: CombatSimulationRequest) -> CombatSimulationResponse:
    """機体・武器・パイロットステータスから命中率・クリティカル率・ダメージを計算する.

    - `trials` を指定すると、決定論値に加えてモンテカルロ試行の統計値を返す
    - `attacker_weapon_id` が `attacker_spec.weapons` に存在しない場合は 422 を返す
    - `attack_sector` が不正な値の場合は 422 を返す
    """
    try:
        return CombatSimulationService.simulate(data)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e


# ===========================================================
# NPC(Pilot) データ管理 エンドポイント (Issue #441)
# ===========================================================


def _pilot_to_entry(pilot: Pilot) -> NpcPilotEntry:
    """Pilot モデルを NpcPilotEntry レスポンスに変換する."""
    return NpcPilotEntry(
        id=pilot.id,
        user_id=pilot.user_id,
        name=pilot.name,
        npc_personality=pilot.npc_personality,
        is_ace=PilotService.is_ace_pilot(pilot),
        level=pilot.level,
        exp=pilot.exp,
        credits=pilot.credits,
        skill_points=pilot.skill_points,
        status_points=pilot.status_points,
        sht=pilot.sht,
        mel=pilot.mel,
        intel=pilot.intel,
        ref=pilot.ref,
        tou=pilot.tou,
        luk=pilot.luk,
        awq=pilot.awq,
        mobile_suit_count=0,
        active_mobile_suit_id=pilot.active_mobile_suit_id,
        created_at=pilot.created_at,
        updated_at=pilot.updated_at,
    )


def _mobile_suit_to_npc_entry(ms: MobileSuit) -> NpcMobileSuitEntry:
    """MobileSuit モデルを NpcMobileSuitEntry レスポンスに変換する."""
    return NpcMobileSuitEntry.model_validate(
        {**ms.model_dump(), "weapon_slot_count": resolve_weapon_slot_count(ms)}
    )


@npc_router.get("", response_model=list[NpcPilotEntry])
def list_npcs(
    personality: str | None = None,
    min_level: int | None = None,
    max_level: int | None = None,
    ace_only: bool | None = None,
    session: Session = Depends(get_session),
) -> list[NpcPilotEntry]:
    """NPC(is_npc=True)パイロット一覧を返す.

    - `personality`: 性格タイプで絞り込む (AGGRESSIVE/CAUTIOUS/SNIPER)
    - `min_level` / `max_level`: レベル範囲で絞り込む
    - `ace_only`: True でエース由来のNPCのみ、False で通常NPCのみに絞り込む
    """
    pilots = PilotService.list_npc_pilots(
        session,
        personality=personality,
        min_level=min_level,
        max_level=max_level,
        ace_only=ace_only,
    )
    counts = PilotService.count_owned_mobile_suits_by_user_id(
        session, [pilot.user_id for pilot in pilots]
    )
    entries = []
    for pilot in pilots:
        entry = _pilot_to_entry(pilot)
        entry.mobile_suit_count = counts.get(pilot.user_id, 0)
        entries.append(entry)
    return entries


@npc_router.get("/{pilot_id}", response_model=NpcPilotDetail)
def get_npc(
    pilot_id: uuid.UUID,
    session: Session = Depends(get_session),
) -> NpcPilotDetail:
    """NPCパイロットの詳細（所有機体一覧付き）を返す."""
    pilot = PilotService.get_npc_pilot_by_id(session, pilot_id)
    if pilot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"NPC pilot '{pilot_id}' not found.",
        )
    mobile_suits = PilotService.get_owned_mobile_suits(session, pilot.user_id)
    entry = _pilot_to_entry(pilot)
    return NpcPilotDetail(
        **entry.model_dump(exclude={"mobile_suit_count"}),
        mobile_suit_count=len(mobile_suits),
        mobile_suits=[_mobile_suit_to_npc_entry(ms) for ms in mobile_suits],
    )


@npc_router.put("/{pilot_id}", response_model=NpcPilotDetail)
def update_npc(
    pilot_id: uuid.UUID,
    data: NpcPilotUpdate,
    session: Session = Depends(get_session),
) -> NpcPilotDetail:
    """NPCパイロットのステータス（レベル/exp/credits/各種能力値等）と出撃機体を更新する.

    - `active_mobile_suit_id` がそのパイロットの所有機でない場合は 422 を返す
    """
    try:
        updated = PilotService.update_npc_pilot(session, pilot_id, data)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"NPC pilot '{pilot_id}' not found.",
        )
    return get_npc(pilot_id, session)


def _get_npc_pilot_or_404(session: Session, pilot_id: uuid.UUID) -> Pilot:
    pilot = PilotService.get_npc_pilot_by_id(session, pilot_id)
    if pilot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"NPC pilot '{pilot_id}' not found.",
        )
    return pilot


@npc_router.post(
    "/{pilot_id}/mobile-suits",
    response_model=NpcMobileSuitEntry,
    status_code=status.HTTP_201_CREATED,
)
def create_npc_mobile_suit(
    pilot_id: uuid.UUID,
    data: NpcMobileSuitCreate,
    session: Session = Depends(get_session),
) -> NpcMobileSuitEntry:
    """機体マスターのスペックをコピーして NPC に機体を追加する.

    - NPC パイロットまたは機体マスターが存在しない場合は 404 を返す
    """
    pilot = _get_npc_pilot_or_404(session, pilot_id)
    created = MobileSuitService.create_npc_mobile_suit_from_master(
        session, pilot, data.master_mobile_suit_id
    )
    if created is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Master mobile suit '{data.master_mobile_suit_id}' not found.",
        )
    return _mobile_suit_to_npc_entry(created)


@npc_router.put("/{pilot_id}/mobile-suits/{ms_id}", response_model=NpcMobileSuitEntry)
def update_npc_mobile_suit(
    pilot_id: uuid.UUID,
    ms_id: uuid.UUID,
    data: NpcMobileSuitUpdate,
    session: Session = Depends(get_session),
) -> NpcMobileSuitEntry:
    """NPCパイロットが所有する機体のスペック（武装含む）を更新する.

    - `ms_id` が `pilot_id` の所有機体でない場合は 404 を返す
    - 武装が空、武装が武器スロット数を超える、武器 ID が重複する、
      または欠損部位名が不正な場合は 422 を返す
    """
    pilot = _get_npc_pilot_or_404(session, pilot_id)
    ms = next(
        (
            owned
            for owned in PilotService.get_owned_mobile_suits(session, pilot.user_id)
            if owned.id == ms_id
        ),
        None,
    )
    if ms is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Mobile suit '{ms_id}' not owned by NPC pilot '{pilot_id}'.",
        )

    try:
        updated = MobileSuitService.update_npc_mobile_suit(session, ms, data)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e
    return _mobile_suit_to_npc_entry(updated)


# ===========================================================
# プレイヤーのパイロットと所有機（読み取り専用、Issue #705）
# ===========================================================
# ローカルシミュレータの fetch で出撃機体を選ぶために使う。書き込みは作らない
# （pilots.active_mobile_suit_id も設定しない）。

PLAYER_LIST_MAX_LIMIT = 200


@player_router.get("", response_model=list[AdminPlayerPilotEntry])
def list_player_pilots(
    name: str | None = None,
    limit: int = Query(default=50, ge=1, le=PLAYER_LIST_MAX_LIMIT),
    session: Session = Depends(get_session),
) -> list[AdminPlayerPilotEntry]:
    """プレイヤー（is_npc=False）のパイロットを名前順に返す.

    - `name`: 名前の部分一致（大文字小文字を区別しない）で絞り込む
    - `limit`: 最大件数
    """
    pilots = PilotService.list_player_pilots(session, name=name, limit=limit)
    counts = PilotService.count_owned_mobile_suits_by_user_id(
        session, [pilot.user_id for pilot in pilots]
    )
    return [
        AdminPlayerPilotEntry(
            id=pilot.id,
            user_id=pilot.user_id,
            name=pilot.name,
            level=pilot.level,
            mobile_suit_count=counts.get(pilot.user_id, 0),
        )
        for pilot in pilots
    ]


@player_router.get(
    "/{pilot_id}/mobile-suits", response_model=list[AdminOwnedMobileSuitEntry]
)
def list_player_mobile_suits(
    pilot_id: uuid.UUID,
    session: Session = Depends(get_session),
) -> list[AdminOwnedMobileSuitEntry]:
    """プレイヤーのパイロットの所有機を名前順に返す."""
    pilot = PilotService.get_player_pilot_by_id(session, pilot_id)
    if pilot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Player pilot '{pilot_id}' not found.",
        )
    suits = PilotService.get_owned_mobile_suits(session, pilot.user_id)
    return [
        AdminOwnedMobileSuitEntry(
            id=suit.id,
            name=suit.name,
            master_mobile_suit_id=suit.master_mobile_suit_id,
            is_active=suit.id == pilot.active_mobile_suit_id,
        )
        for suit in sorted(suits, key=lambda suit: suit.name)
    ]


# ===========================================================
# エースパイロット マスターデータ CRUD エンドポイント
# ===========================================================


@ace_pilot_router.get("", response_model=list[AcePilotEntry])
def list_ace_pilots(
    session: Session = Depends(get_session),
) -> list[AcePilotEntry]:
    """全エースパイロット一覧を返す."""
    return [
        AcePilotEntry.model_validate(r) for r in AcePilotService.get_ace_pilots(session)
    ]


@ace_pilot_router.post(
    "", response_model=AcePilotEntry, status_code=status.HTTP_201_CREATED
)
def create_ace_pilot(
    data: AcePilotCreate,
    session: Session = Depends(get_session),
) -> AcePilotEntry:
    """新規エースパイロットを追加する.

    - id はスネークケース英数字のみ許可（例: ace_char_aznable）
    - mobile_suit.weapons は最低1件必須
    - id が重複している場合は 409 を返す
    """
    try:
        result = AcePilotService.create_ace_pilot(session, data)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e
    return AcePilotEntry.model_validate(result)


@ace_pilot_router.put("/{ace_id}", response_model=AcePilotEntry)
def update_ace_pilot(
    ace_id: str,
    data: AcePilotUpdate,
    session: Session = Depends(get_session),
) -> AcePilotEntry:
    """既存エースパイロットを更新する."""
    try:
        result = AcePilotService.update_ace_pilot(session, ace_id, data)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e

    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ace pilot '{ace_id}' not found.",
        )
    return AcePilotEntry.model_validate(result)


@ace_pilot_router.delete("/{ace_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_ace_pilot(
    ace_id: str,
    session: Session = Depends(get_session),
) -> None:
    """エースパイロットを削除する."""
    if not AcePilotService.delete_ace_pilot(session, ace_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ace pilot '{ace_id}' not found.",
        )


# ===========================================================
# ドロップテーブル エンドポイント
# ===========================================================


@drop_table_router.get("", response_model=list[DropTableScopeSummary])
def list_drop_tables(
    session: Session = Depends(get_session),
) -> list[DropTableScopeSummary]:
    """共通テーブルと全戦域について、テーブルの有無を返す.

    - 戦域は巡回順に並べる。無効な戦域も含める
    """
    return DropTableService.list_scopes(session)


@drop_table_router.get("/batch", response_model=DropTableDetail)
def get_batch_drop_table(
    session: Session = Depends(get_session),
) -> DropTableDetail:
    """定期バトルの共通テーブルを返す.

    - テーブルが無ければ、ドロップ率0・エントリー無しの既定値を返す
    """
    return DropTableService.get_detail(session, DropScope.batch())


@drop_table_router.put("/batch", response_model=DropTableDetail)
def update_batch_drop_table(
    data: DropTableUpdate,
    session: Session = Depends(get_session),
) -> DropTableDetail:
    """定期バトルの共通テーブルを保存する.

    - テーブルが無ければ作成する。エントリーは入力の内容で置き換える
    - 重複した設計図・技術や、マスターに無い設計図・技術がある場合は 422 を返す
    """
    try:
        return DropTableService.save(session, DropScope.batch(), data)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e


@drop_table_router.get("/theaters/{theater_id}", response_model=DropTableDetail)
def get_theater_drop_table(
    theater_id: str,
    session: Session = Depends(get_session),
) -> DropTableDetail:
    """戦域のドロップテーブルを返す.

    - テーブルが無ければ、共通テーブルの内容を uses_common_table=true で返す
    - 戦域が無い場合は 404 を返す
    """
    try:
        return DropTableService.get_detail(session, DropScope.theater(theater_id))
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e)) from e


@drop_table_router.put("/theaters/{theater_id}", response_model=DropTableDetail)
def update_theater_drop_table(
    theater_id: str,
    data: DropTableUpdate,
    session: Session = Depends(get_session),
) -> DropTableDetail:
    """戦域のドロップテーブルを保存する.

    - テーブルが無ければ作成する。以降、その戦域は共通テーブルを使わない
    - 戦域が無い場合は 404 を返す
    - 重複した設計図・技術や、マスターに無い設計図・技術がある場合は 422 を返す
    """
    try:
        return DropTableService.save(session, DropScope.theater(theater_id), data)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e


@drop_table_router.delete(
    "/theaters/{theater_id}", status_code=status.HTTP_204_NO_CONTENT
)
def delete_theater_drop_table(
    theater_id: str,
    session: Session = Depends(get_session),
) -> None:
    """戦域のドロップテーブルを削除する。以降、その戦域は共通テーブルを使う.

    - テーブルが無い場合は 404 を返す
    """
    if not DropTableService.delete_theater_table(session, theater_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Drop table for theater '{theater_id}' not found.",
        )


# ===========================================================
# 技術マスター CRUD エンドポイント
# ===========================================================


@technology_router.get("", response_model=list[MasterTechnologyEntry])
def list_technologies(
    session: Session = Depends(get_session),
) -> list[MasterTechnologyEntry]:
    """全技術マスターを技術ID順に返す."""
    return [
        TechnologyService.to_entry(tech)
        for tech in TechnologyService.list_technologies(session)
    ]


@technology_router.post(
    "", response_model=MasterTechnologyEntry, status_code=status.HTTP_201_CREATED
)
def create_technology(
    data: MasterTechnologyCreate,
    session: Session = Depends(get_session),
) -> MasterTechnologyEntry:
    """技術マスターを追加する.

    - id はスネークケース英数字のみ許可（例: beam_generator_tech）
    - level_thresholds は1要素以上で、正の整数の狭義単調増加
    - id が重複している場合は 409 を返す
    """
    try:
        tech = TechnologyService.create_technology(session, data)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e
    return TechnologyService.to_entry(tech)


@technology_router.put("/{tech_id}", response_model=MasterTechnologyEntry)
def update_technology(
    tech_id: str,
    data: MasterTechnologyUpdate,
    session: Session = Depends(get_session),
) -> MasterTechnologyEntry:
    """技術マスターを更新する.

    - 最大Lvを、設計図に設定された必要Lvより下げる場合は 422 を返す
    """
    try:
        tech = TechnologyService.update_technology(session, tech_id, data)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e
    if tech is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Technology '{tech_id}' not found.",
        )
    return TechnologyService.to_entry(tech)


@technology_router.delete("/{tech_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_technology(
    tech_id: str,
    session: Session = Depends(get_session),
) -> None:
    """技術マスターを削除する.

    - 設計図の購入条件・ドロップテーブルから参照されている場合は 409 を返す
    - プレイヤーの累計断片数も削除する
    """
    try:
        deleted = TechnologyService.delete_technology(session, tech_id)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Technology '{tech_id}' not found.",
        )


# ===========================================================
# 環境タイプ CRUD エンドポイント
# ===========================================================


@environment_router.get("", response_model=list[MasterEnvironmentEntry])
def list_environments(
    session: Session = Depends(get_session),
) -> list[MasterEnvironmentEntry]:
    """全環境タイプを環境ID順に返す."""
    return [
        TheaterService.to_environment_entry(environment)
        for environment in TheaterService.list_environments(session)
    ]


@environment_router.post(
    "", response_model=MasterEnvironmentEntry, status_code=status.HTTP_201_CREATED
)
def create_environment(
    data: MasterEnvironmentCreate,
    session: Session = Depends(get_session),
) -> MasterEnvironmentEntry:
    """環境タイプを追加する.

    - id は大文字スネークケース英数字のみ許可（例: FOREST）
    - id が重複している場合は 409 を返す
    """
    try:
        environment = TheaterService.create_environment(session, data)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e
    return TheaterService.to_environment_entry(environment)


@environment_router.put("/{environment_id}", response_model=MasterEnvironmentEntry)
def update_environment(
    environment_id: str,
    data: MasterEnvironmentUpdate,
    session: Session = Depends(get_session),
) -> MasterEnvironmentEntry:
    """環境タイプを更新する。id は変更できない."""
    environment = TheaterService.update_environment(session, environment_id, data)
    if environment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Environment '{environment_id}' not found.",
        )
    return TheaterService.to_environment_entry(environment)


@environment_router.delete("/{environment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_environment(
    environment_id: str,
    session: Session = Depends(get_session),
) -> None:
    """環境タイプを削除する.

    - 戦域から参照されている場合は 409 を返す
    """
    try:
        deleted = TheaterService.delete_environment(session, environment_id)
    except TheaterConflictError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Environment '{environment_id}' not found.",
        )


# ===========================================================
# 戦域 CRUD エンドポイント
# ===========================================================


@theater_router.get("", response_model=list[MasterTheaterEntry])
def list_theaters(
    session: Session = Depends(get_session),
) -> list[MasterTheaterEntry]:
    """全戦域を巡回順に返す。無効な戦域も含める."""
    return [
        TheaterService.to_theater_entry(theater)
        for theater in TheaterService.list_theaters(session)
    ]


@theater_router.get("/rotation", response_model=list[TheaterForecast])
def get_theater_rotation(
    days: int = Query(default=ROTATION_DEFAULT_DAYS, ge=1, le=ROTATION_MAX_DAYS),
    session: Session = Depends(get_session),
) -> list[TheaterForecast]:
    """今回と、その後 days − 1 回分の開催の戦域・濃度を返す.

    計算は公開の予報 API と同じ。今回は OPEN ルームに保存した値を返す。
    """
    return TheaterForecastService.forecast(session, days)


@theater_router.post(
    "", response_model=MasterTheaterEntry, status_code=status.HTTP_201_CREATED
)
def create_theater(
    data: MasterTheaterCreate,
    session: Session = Depends(get_session),
) -> MasterTheaterEntry:
    """戦域を追加する.

    - id はスネークケース英数字のみ許可（例: solomon）
    - 環境タイプが無い場合は 422、id が重複している場合は 409 を返す
    """
    try:
        theater = TheaterService.create_theater(session, data)
    except LookupError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e
    return TheaterService.to_theater_entry(theater)


@theater_router.put("/{theater_id}", response_model=MasterTheaterEntry)
def update_theater(
    theater_id: str,
    data: MasterTheaterUpdate,
    session: Session = Depends(get_session),
) -> MasterTheaterEntry:
    """戦域を更新する.

    - 環境タイプが無い場合は 422 を返す
    - 最後の有効な戦域を無効にする場合は 409 を返す
    """
    try:
        theater = TheaterService.update_theater(session, theater_id, data)
    except TheaterConflictError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e)
        ) from e
    if theater is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Theater '{theater_id}' not found.",
        )
    return TheaterService.to_theater_entry(theater)


@theater_router.delete("/{theater_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_theater(
    theater_id: str,
    session: Session = Depends(get_session),
) -> None:
    """戦域を削除する.

    - 最後の有効な戦域、終了していないルームの戦域は 409 を返す
    - 終了したルームとバトル結果の theater_id は残す
    """
    try:
        deleted = TheaterService.delete_theater(session, theater_id)
    except TheaterConflictError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Theater '{theater_id}' not found.",
        )
