"""自動生成 NPC の Heat Hawk のバックフィル（backfill_npc_heat_hawk）のテスト."""

from sqlmodel import Session

from app.engine.battle_utils import is_melee_weapon
from app.models.models import MobileSuit, Pilot, Weapon
from app.services.npc_heat_hawk_backfill_service import backfill_npc_heat_hawk


def _weapon(weapon_id: str, name: str = "Heat Hawk", **spec: object) -> Weapon:
    return Weapon(id=weapon_id, name=name, power=150, range=100, accuracy=80, **spec)


def _create_suit(
    session: Session, user_id: str, weapons: list[Weapon], is_npc: bool = True
) -> MobileSuit:
    session.add(Pilot(user_id=user_id, name=user_id, is_npc=is_npc))
    suit = MobileSuit(
        user_id=user_id,
        name="Zaku II (NPC)",
        max_hp=700,
        current_hp=700,
        armor=40,
        mobility=1.0,
        weapons=weapons,
    )
    session.add(suit)
    session.commit()
    return suit


def _load_weapons(session: Session, suit: MobileSuit) -> list[Weapon]:
    session.refresh(suit)
    return [Weapon(**w) if isinstance(w, dict) else w for w in suit.weapons]


def test_backfill_fixes_only_generated_npc_heat_hawk(session: Session) -> None:
    """自動生成 NPC の Heat Hawk だけを直し、ほかの武器と値は変えないこと."""
    machine_gun = _weapon("npc_weapon_a", name="Zaku Machine Gun")
    heat_hawk = _weapon("npc_weapon_b")
    target = _create_suit(session, "npc-target", [machine_gun, heat_hawk])
    master_weapon = _create_suit(session, "npc-master", [_weapon("heat_hawk")])
    tuned = _create_suit(
        session, "npc-tuned", [_weapon("npc_weapon_c", is_melee=True, optimal_range=40)]
    )
    player = _create_suit(
        session, "user_player", [_weapon("npc_weapon_d")], is_npc=False
    )
    untouched = [(s, _load_weapons(session, s)) for s in (master_weapon, tuned, player)]

    report = backfill_npc_heat_hawk(session)
    session.commit()

    assert (report.suits, report.weapons) == (1, 1)
    fixed_gun, fixed_hawk = _load_weapons(session, target)
    assert fixed_gun == machine_gun
    assert is_melee_weapon(fixed_hawk)
    assert fixed_hawk == heat_hawk.model_copy(
        update={"is_melee": True, "weapon_type": "MELEE", "optimal_range": 67.0}
    )
    for suit, before in untouched:
        assert _load_weapons(session, suit) == before


def test_backfill_is_idempotent(session: Session) -> None:
    """直したあとの2回目は何も更新しないこと."""
    _create_suit(session, "npc-target", [_weapon("npc_weapon_a")])
    backfill_npc_heat_hawk(session)
    session.commit()

    assert not backfill_npc_heat_hawk(session).has_changes
