"""両手持ちの武器のスロットの役割・装備の検証・持ち替えのテスト."""

import uuid

import pytest
from fastapi import HTTPException
from sqlmodel import Session

from app.engine.constants import get_weapon_slot_role_for_weapon
from app.engine.simulation import BattleSimulator
from app.models.models import MobileSuit, PlayerWeapon, Vector3, Weapon
from app.services.mobile_suit_service import (
    MobileSuitService,
    validate_npc_weapons,
)
from app.services.weapon_service import WeaponService


def _weapon(weapon_id: str, **fields: object) -> Weapon:
    return Weapon(
        **{
            "id": weapon_id,
            "name": weapon_id,
            "power": 100,
            "range": 550.0,
            "optimal_range": 420.0,
            "accuracy": 80.0,
            **fields,
        }
    )


SNIPER = _weapon(
    "sniper", range=1100.0, optimal_range=850.0, cooldown_sec=5.0, is_two_handed=True
)
SPRAY = _weapon("spray", cooldown_sec=0.5)
SABER = _weapon("saber", range=150.0, optimal_range=100.0, is_melee=True)


def test_other_weapons_move_to_rack() -> None:
    """右腕が両手持ちなら、2番目の武器はラックに入る."""
    weapons = [SNIPER, SPRAY]
    assert get_weapon_slot_role_for_weapon(weapons, "sniper") == "RIGHT_ARM"
    assert get_weapon_slot_role_for_weapon(weapons, "spray") == "RACK"


@pytest.mark.parametrize(
    "validate",
    [
        lambda weapons: validate_npc_weapons(weapons, 2),
        lambda weapons: MobileSuitService._validate_weapon_constraints(weapons, 2, 0),
    ],
)
def test_masters_accept_two_handed_only_in_first_slot(validate) -> None:  # type: ignore[no-untyped-def]
    """機体マスターと NPC 機では、両手持ちを先頭にだけ置ける."""
    validate([SNIPER, SPRAY])
    with pytest.raises(ValueError, match="first slot"):
        validate([SPRAY, SNIPER])


def test_equip_two_handed_only_on_right_arm(session: Session) -> None:
    """プレイヤーの装備では、右腕以外を 400 で断る."""
    suit = MobileSuit(
        user_id="u1",
        name="Test GM",
        max_hp=800,
        current_hp=800,
        armor=50,
        mobility=1.0,
        weapons=[SPRAY],
        side="PLAYER",
    )
    rifle = PlayerWeapon(
        user_id="u1",
        master_weapon_id="sniper",
        base_snapshot=SNIPER.model_dump(),
        custom_stats={},
    )
    session.add(suit)
    session.add(rifle)
    session.commit()

    with pytest.raises(HTTPException) as error:
        WeaponService.equip_weapon(session, "u1", rifle.id, suit.id, 1)
    assert error.value.status_code == 400
    assert "右腕" in error.value.detail

    equipped = WeaponService.equip_weapon(session, "u1", rifle.id, suit.id, 0)
    # DB から読み直した武器は dict になる
    assert Weapon.model_validate(equipped.weapons[0]).is_two_handed


def _battle(
    weapons: list[Weapon], distance: float, en: float = 1000.0
) -> tuple[BattleSimulator, MobileSuit, MobileSuit, dict]:
    def unit(side: str, x: float, unit_weapons: list[Weapon]) -> MobileSuit:
        return MobileSuit(
            id=uuid.uuid4(),
            name=side,
            max_hp=500,
            current_hp=500,
            armor=0,
            mobility=1.0,
            max_en=1000,
            en_recovery=50,
            position=Vector3(x=x, y=0, z=0),
            weapons=unit_weapons,
            side=side,
            team_id=side,
        )

    player = unit("PLAYER", 0, weapons)
    enemy = unit("ENEMY", distance, [_weapon("enemy")])
    sim = BattleSimulator(player, [enemy])
    player.position = Vector3(x=0, y=0, z=0)
    enemy.position = Vector3(x=distance, y=0, z=0)
    resources = sim.unit_resources[str(player.id)]
    resources["active_weapon_id"] = weapons[0].id
    resources["current_en"] = en
    # 撃った直後。再使用待ちは、持ち替え時間（1.5 秒）より長い
    resources["weapon_states"][weapons[0].id] = {
        "current_ammo": None,
        "cooldown_remaining_sec": 5.0,
    }
    return sim, player, enemy, resources


def test_keeps_long_range_weapon_while_sub_weapon_cannot_reach() -> None:
    """副武装が届かない距離では、再使用を待ち、間合いの基準も変えない."""
    sim, player, enemy, resources = _battle([SNIPER, SPRAY], 850.0)

    assert sim._select_weapon_with_switch_policy(player, enemy) is None
    assert resources["active_weapon_id"] == "sniper"
    reference = sim._get_reference_weapon(player, enemy)
    assert reference is not None and reference.id == "sniper"


def test_waits_for_en_recovery_at_long_range() -> None:
    """EN が足りなくても、回復を待てば撃てるなら持ち替えない."""
    sniper = SNIPER.model_copy(update={"en_cost": 250})
    sim, player, enemy, resources = _battle([sniper, SPRAY], 850.0, en=100.0)

    sim._select_weapon_with_switch_policy(player, enemy)
    assert resources["active_weapon_id"] == "sniper"


def test_switches_to_sub_weapon_when_enemy_closes_in() -> None:
    """副武装が届く距離まで詰められたら、再使用を待たずに持ち替える."""
    sim, player, enemy, resources = _battle([SNIPER, SPRAY], 300.0)

    sim._select_weapon_with_switch_policy(player, enemy)
    assert resources["active_weapon_id"] == "spray"


def test_returns_to_long_range_weapon_when_enemy_leaves() -> None:
    """副武装の射程より離れたら、長射程の武器に戻る."""
    sim, player, enemy, resources = _battle([SPRAY, SNIPER], 850.0)
    resources["weapon_states"]["spray"]["cooldown_remaining_sec"] = 0.0

    sim._select_weapon_with_switch_policy(player, enemy)
    assert resources["active_weapon_id"] == "sniper"


def test_melee_sub_weapon_is_not_affected() -> None:
    """格闘武器への持ち替えは、届かない距離でも今までどおり行う."""
    sim, player, enemy, resources = _battle([SNIPER, SABER], 850.0)

    sim._select_weapon_with_switch_policy(player, enemy)
    assert resources["active_weapon_id"] == "saber"
