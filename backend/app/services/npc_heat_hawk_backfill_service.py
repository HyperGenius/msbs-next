"""保存済みの自動生成 NPC の Heat Hawk を、格闘武器に直す.

NPC の機体は DB に保存され、次のバトルでも使われる。
生成処理を直しても、保存済みの機体の武器は変わらない。

- 対象は、自動生成の武器 ID を持つ Heat Hawk だけにする
- 威力・射程・命中率は変えない
- 格闘武器になっている Heat Hawk は、管理画面で調整した値を残すため変えない
"""

from dataclasses import dataclass
from typing import Any

from sqlalchemy.orm import attributes
from sqlmodel import Session, col, select

from app.core.npc_data import (
    NPC_HEAT_HAWK_NAME,
    NPC_WEAPON_ID_PREFIX,
    npc_heat_hawk_melee_spec,
)
from app.engine.battle_utils import is_melee_weapon
from app.models.models import MobileSuit, Pilot, Weapon


@dataclass
class NpcHeatHawkBackfillReport:
    """格闘武器に直す（直した）件数."""

    suits: int = 0
    weapons: int = 0

    @property
    def has_changes(self) -> bool:
        """更新する行が1つでもあるか."""
        return self.suits > 0


def _needs_fix(weapon: Weapon) -> bool:
    return (
        weapon.name == NPC_HEAT_HAWK_NAME
        and weapon.id.startswith(NPC_WEAPON_ID_PREFIX)
        and not is_melee_weapon(weapon)
    )


def backfill_npc_heat_hawk(session: Session) -> NpcHeatHawkBackfillReport:
    """NPC の機体の Heat Hawk を格闘武器に直し、直した件数を返す.

    commit はしない。呼び出し元が結果を見て commit か rollback を選ぶ。
    """
    report = NpcHeatHawkBackfillReport()
    npc_user_ids = select(Pilot.user_id).where(col(Pilot.is_npc).is_(True))
    stmt = select(MobileSuit).where(col(MobileSuit.user_id).in_(npc_user_ids))
    for suit in session.exec(stmt).all():
        new_weapons: list[Any] = []
        fixed = 0
        for raw in suit.weapons or []:
            weapon = Weapon(**raw) if isinstance(raw, dict) else raw
            if not _needs_fix(weapon):
                new_weapons.append(raw)
                continue
            new_weapons.append(
                weapon.model_copy(update=npc_heat_hawk_melee_spec(weapon.range))
            )
            fixed += 1
        if fixed:
            suit.weapons = new_weapons
            attributes.flag_modified(suit, "weapons")
            session.add(suit)
            report.suits += 1
            report.weapons += fixed
    return report
