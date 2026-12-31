"""`MobileSuit` から戦闘用ユニットへの変換のテスト."""

import gc
import uuid

import pytest
from sqlmodel import Session, SQLModel, create_engine

from app.engine.battle_unit import BattleUnit, to_battle_unit, to_battle_units
from app.engine.simulation import BattleSimulator
from app.models.models import MobileSuit, Vector3, Weapon
from app.services.battle_execution import run_battle, seed_battle_rngs


def _suit(index: int, side: str) -> MobileSuit:
    return MobileSuit(
        id=uuid.UUID(int=index + 1),
        name=f"MS-{index}",
        max_hp=300,
        current_hp=300,
        armor=5,
        mobility=1.0,
        position=Vector3(x=300.0 * index, y=0, z=500),
        sensor_range=900,
        side=side,
        team_id=side,
        weapons=[
            Weapon(id=f"rifle-{index}", name="Rifle", power=60, range=600, accuracy=80)
        ],
    )


def _suits() -> tuple[MobileSuit, list[MobileSuit]]:
    return _suit(0, "PLAYER"), [
        _suit(1, "PLAYER"),
        _suit(2, "ENEMY"),
        _suit(3, "ENEMY"),
    ]


def test_every_field_is_readable() -> None:
    """全フィールドと、エンジンが使うメソッドの結果が元の機体と同じになる."""
    suit = _suit(0, "PLAYER")
    unit = to_battle_unit(suit)

    assert isinstance(unit, BattleUnit)
    for name in MobileSuit.model_fields:
        assert getattr(unit, name) is getattr(suit, name)
    assert unit.id_str == suit.id_str == str(suit.id)
    assert unit.get_active_weapon() is suit.weapons[0]


def test_writes_are_shared_both_ways() -> None:
    """変換後のユニットと元の機体のどちらに代入しても、両方に反映される."""
    suit = _suit(0, "PLAYER")
    unit = to_battle_unit(suit)

    unit.current_hp = 7
    unit.normalize_parts()
    suit.position = Vector3(x=1, y=2, z=3)

    assert suit.current_hp == 7
    assert suit.model_dump()["current_hp"] == 7
    assert suit.parts and suit.parts is unit.parts
    assert unit.position.y == 2


def test_unit_survives_without_reference_to_source() -> None:
    """元の機体への参照を呼び出し側が捨てても、ユニットは使える."""
    unit = to_battle_unit(_suit(0, "PLAYER"))
    gc.collect()

    assert unit.name == "MS-0"


def test_suit_in_session_is_rejected() -> None:
    """DB セッションに属する機体は、変更が保存されないので変換を拒む."""
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    suit = _suit(0, "PLAYER")
    with Session(engine) as session:
        session.add(suit)
        with pytest.raises(ValueError, match="セッション"):
            to_battle_unit(suit)


def test_conversion_does_not_change_battle() -> None:
    """同じシードなら、変換の有無でログも戦闘後の機体も変わらない."""
    results = []
    for convert in (False, True):
        player, enemies = _suits()
        seed_battle_rngs(734)
        sim = (
            BattleSimulator(*to_battle_units(player, enemies))
            if convert
            else BattleSimulator(player, enemies)
        )
        for _ in range(600):
            if sim.is_finished:
                break
            sim.step()
        results.append(
            (
                [log.model_dump_json() for log in sim.logs],
                [suit.model_dump_json() for suit in [player, *enemies]],
            )
        )

    assert results[0] == results[1]
    assert any(log for log in results[0][0] if '"DAMAGE"' in log or '"ATTACK"' in log)


def test_run_battle_updates_original_suits() -> None:
    """`run_battle()` の後、渡した機体に戦闘後の HP が入っている."""
    player, enemies = _suits()
    seed_battle_rngs(734)

    outcome = run_battle(player, enemies)

    assert isinstance(outcome.simulator.player, BattleUnit)
    suits = [player, *enemies]
    assert [s.current_hp for s in suits] == [
        u.current_hp for u in outcome.simulator.units
    ]
    assert any(s.current_hp < s.max_hp for s in suits)
