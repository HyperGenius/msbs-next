"""射撃武器の射程と、機体の索敵範囲・最高速度を、決めた値に変える.

射程だけを伸ばすと、撃ち始める距離が索敵範囲で頭打ちになる。
そのため、マスターとそのコピーを 1 回の処理でまとめて変える。

- 武器マスター・機体マスター・エース機: 表の値にする。表に無い ID は変えない
- 自動生成の NPC（保存済み）: 機体マスターを持たないため、生成処理と同じ幅へ直す
- 所有済みの武器と機体: マスターの同期処理で反映する
"""

from collections import Counter
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import attributes
from sqlmodel import Session, col, select

from app.core.npc_data import (
    NPC_RIFLE_NAME,
    NPC_RIFLE_OPTIMAL_RANGE,
    NPC_RIFLE_RANGE_SCALE,
    NPC_SENSOR_RANGE,
    NPC_WEAPON_ID_PREFIX,
)
from app.models.models import (
    AcePilot,
    MasterMobileSuit,
    MasterWeapon,
    MobileSuit,
    Pilot,
    Weapon,
)
from app.services.mobile_suit_en_sync_service import (
    MobileSuitEnSyncReport,
    sync_mobile_suit_en,
)
from app.services.weapon_master_sync_service import (
    WeaponMasterSyncReport,
    sync_weapon_master,
)

# 武器 ID → (射程, 最適距離) (m)。エース機と練習機の専用武器を含む。
WEAPON_RANGES: dict[str, tuple[float, float]] = {
    "beam_rifle": (850.0, 600.0),
    "beam_rifle_gelgoog": (820.0, 580.0),
    "hyper_bazooka": (700.0, 500.0),
    "giant_bazooka": (650.0, 500.0),
    "zaku_mg": (600.0, 450.0),
    "beam_spray_gun": (550.0, 420.0),
    "trainer_spray_gun": (550.0, 420.0),
    "trainer_machine_gun": (550.0, 420.0),
    "ace_beam_rifle": (950.0, 650.0),
    "ace_funnel": (1050.0, 800.0),
    "ace_zaku_mg": (750.0, 525.0),
    "ace_fedayeen_rifle": (700.0, 525.0),
    "ace_gatling_shield": (450.0, 300.0),
}

# 機体マスター ID → (索敵範囲 (m), 最高速度 (m/s))。
SUIT_SENSOR_AND_SPEED: dict[str, tuple[float, float]] = {
    "gundam": (900.0, 92.0),
    "gelgoog": (850.0, 90.0),
    "gm": (780.0, 82.0),
    "zaku_ii": (750.0, 80.0),
    "zaku_ii_c": (750.0, 80.0),
    "zaku_ii_f": (700.0, 76.0),
    "dom": (700.0, 84.0),
    "gouf": (700.0, 105.0),
    "gm_trainer": (750.0, 76.0),
    "zaku_ii_trainer": (750.0, 76.0),
}

# エース ID → (索敵範囲 (m), 最高速度 (m/s))。
ACE_SENSOR_AND_SPEED: dict[str, tuple[float, float]] = {
    "ace_amuro_ray": (1050.0, 98.0),
    "ace_char_aznable": (950.0, 120.0),
    "ace_haman_karn": (1100.0, 95.0),
    "ace_ramba_ral": (850.0, 110.0),
    "ace_yazan_gable": (900.0, 105.0),
}

WEAPON_FIELDS = ("range", "optimal_range")
TARGET_MASTER_WEAPON = "master_weapons"
TARGET_MASTER_SUIT = "master_mobile_suits"
TARGET_ACE = "ace_pilots"
TARGET_NPC = "mobile_suits（自動生成のNPC機）"


@dataclass
class EngagementRangeUpdateReport:
    """変わる（変わった）値の集計."""

    # (対象, ID, フィールド, 変更前, 変更後) → 件数
    changes: Counter[tuple[str, str, str, str, str]] = field(default_factory=Counter)
    missing_ids: list[str] = field(default_factory=list)
    """表にあるが DB に無い ID。"""
    weapon_sync: WeaponMasterSyncReport = field(default_factory=WeaponMasterSyncReport)
    suit_sync: MobileSuitEnSyncReport = field(default_factory=MobileSuitEnSyncReport)

    @property
    def has_changes(self) -> bool:
        """更新する行が1つでもあるか."""
        return (
            bool(self.changes)
            or self.weapon_sync.has_changes
            or self.suit_sync.has_changes
        )

    def merge(
        self, target: str, item_id: str, old: dict[str, Any], new: dict[str, Any]
    ) -> dict[str, Any]:
        """`old` に `new` を重ねて返し、変わる値を数える."""
        for name, value in new.items():
            if old.get(name) != value:
                self.changes[
                    (target, item_id, name, str(old.get(name)), str(value))
                ] += 1
        return {**old, **new}


def _weapon_values(weapon_id: str) -> dict[str, float]:
    values = WEAPON_RANGES.get(weapon_id)
    return dict(zip(WEAPON_FIELDS, values, strict=True)) if values else {}


def _suit_values(values: tuple[float, float]) -> dict[str, float]:
    return dict(zip(("sensor_range", "max_speed"), values, strict=True))


def update_suit_specs(
    report: EngagementRangeUpdateReport,
    target: str,
    suit_id: str,
    specs: dict[str, Any],
    values: tuple[float, float],
) -> dict[str, Any]:
    """機体のスペックを、表の索敵範囲・最高速度と武器の射程に変えて返す."""
    updated = report.merge(target, suit_id, specs, _suit_values(values))
    updated["weapons"] = [
        report.merge(target, f"{suit_id}/{w['id']}", w, _weapon_values(w["id"]))
        for w in specs["weapons"]
    ]
    return updated


def _update_masters(session: Session, report: EngagementRangeUpdateReport) -> None:
    weapons = {w.id: w for w in session.exec(select(MasterWeapon)).all()}
    for weapon in weapons.values():
        weapon.weapon = report.merge(
            TARGET_MASTER_WEAPON, weapon.id, weapon.weapon, _weapon_values(weapon.id)
        )
        session.add(weapon)

    for suit_id, values in SUIT_SENSOR_AND_SPEED.items():
        suit = session.get(MasterMobileSuit, suit_id)
        if suit is None:
            report.missing_ids.append(suit_id)
            continue
        suit.specs = update_suit_specs(
            report, TARGET_MASTER_SUIT, suit_id, suit.specs, values
        )
        session.add(suit)

    for ace_id, values in ACE_SENSOR_AND_SPEED.items():
        ace = session.get(AcePilot, ace_id)
        if ace is None:
            report.missing_ids.append(ace_id)
            continue
        ace.mobile_suit = update_suit_specs(
            report, TARGET_ACE, ace_id, ace.mobile_suit, values
        )
        session.add(ace)


def _is_outdated_npc_rifle(weapon: Weapon) -> bool:
    # 最適距離が生成時の既定値のままなら、直していない武器とみなす。
    return (
        weapon.name == NPC_RIFLE_NAME
        and weapon.id.startswith(NPC_WEAPON_ID_PREFIX)
        and weapon.optimal_range == Weapon.model_fields["optimal_range"].default
    )


def _update_generated_npcs(
    session: Session, report: EngagementRangeUpdateReport
) -> None:
    default_sensor = MobileSuit.model_fields["sensor_range"].default
    npc_user_ids = select(Pilot.user_id).where(col(Pilot.is_npc).is_(True))
    stmt = select(MobileSuit).where(col(MobileSuit.user_id).in_(npc_user_ids))
    for suit in session.exec(stmt).all():
        weapons = [
            Weapon(**w) if isinstance(w, dict) else w for w in suit.weapons or []
        ]
        if not any(w.id.startswith(NPC_WEAPON_ID_PREFIX) for w in weapons):
            continue
        if suit.sensor_range == default_sensor:
            suit.sensor_range = NPC_SENSOR_RANGE
            report.changes[
                (
                    TARGET_NPC,
                    "索敵範囲",
                    "sensor_range",
                    str(default_sensor),
                    str(NPC_SENSOR_RANGE),
                )
            ] += 1
        if any(_is_outdated_npc_rifle(w) for w in weapons):
            suit.weapons = [
                w.model_copy(
                    update={
                        "range": round(w.range * NPC_RIFLE_RANGE_SCALE, 1),
                        "optimal_range": NPC_RIFLE_OPTIMAL_RANGE,
                    }
                )
                if _is_outdated_npc_rifle(w)
                else w
                for w in weapons
            ]
            attributes.flag_modified(suit, "weapons")
            report.changes[
                (
                    TARGET_NPC,
                    NPC_RIFLE_NAME,
                    "range",
                    "生成時の値",
                    f"×{NPC_RIFLE_RANGE_SCALE}",
                )
            ] += 1
        session.add(suit)


def update_engagement_ranges(session: Session) -> EngagementRangeUpdateReport:
    """射程・索敵範囲・最高速度を表の値に変え、変わった値を返す.

    commit はしない。呼び出し元が結果を見て commit か rollback を選ぶ。
    """
    report = EngagementRangeUpdateReport()
    _update_masters(session, report)
    _update_generated_npcs(session, report)
    # 同期処理はマスターを読み直すため、先に書き込む。rollback すれば残らない。
    session.flush()
    report.weapon_sync = sync_weapon_master(session, fields=list(WEAPON_FIELDS))
    report.suit_sync = sync_mobile_suit_en(session, include_npc=True)
    return report
