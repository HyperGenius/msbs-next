"""離れた敵へ間合いを詰めるブーストのテスト.

検証項目:
    1. 格闘を狙う機体が、射線の通る離れた敵へブーストで突入し、斬りかかること
    2. 射撃で戦う設定・射撃優先の期間・距離・EN・向きなどで、突入しないこと
    3. 射撃で戦う機体が、射程の外からブーストで近づき、射程に入ったら終えること
    4. 突入中は相手を変えず、行動が変わったらブーストを終えること
"""

from __future__ import annotations

import numpy as np
import pytest

from app.engine import melee_clash, step_move
from app.engine.constants import (
    DASH_START_MAX_ANGLE_DEG,
    DASH_TRIGGER_DISTANCE,
    MELEE_LUNGE_REACH,
    RANGED_DASH_MARGIN,
    UNIT_ROLE_SUPPORT,
)
from app.engine.simulation import BattleSimulator
from app.models.models import MobileSuit, Vector3, Weapon

_CENTER = 2000.0
_RIFLE_RANGE = 400.0
_ATTACK = {"ATTACK": 1.0}


@pytest.fixture(autouse=True)
def _no_random_moves(monkeypatch: pytest.MonkeyPatch) -> None:
    """回避ステップと鍔迫り合いを起こさない."""
    monkeypatch.setattr(step_move, "calculate_step_chance", lambda _ref: 0.0)
    monkeypatch.setattr(melee_clash, "MELEE_CLASH_CHANCE", 0.0)


def _rifle(en_cost: int = 0, max_ammo: int | None = None) -> Weapon:
    return Weapon(
        id="rifle",
        name="Rifle",
        power=1,
        range=_RIFLE_RANGE,
        accuracy=50,
        optimal_range=300.0,
        en_cost=en_cost,
        max_ammo=max_ammo,
    )


def _saber(range_: float = 150.0) -> Weapon:
    return Weapon(
        id="saber",
        name="Beam Saber",
        power=1,
        range=range_,
        accuracy=100,
        optimal_range=100.0,
        is_melee=True,
        weapon_type="MELEE",
    )


def _unit(
    name: str, x: float, weapons: list[Weapon], range_setting: str, z: float = _CENTER
) -> MobileSuit:
    return MobileSuit(
        name=name,
        max_hp=1000,
        current_hp=1000,
        armor=0,
        mobility=1.0,
        position=Vector3(x=x, y=0, z=z),
        weapons=weapons,
        side="PLAYER" if name == "Player" else "ENEMY",
        team_id=name,
        max_en=1000,
        en_recovery=0,
        sensor_range=3000,
        tactics={"priority": "CLOSEST", "range": range_setting},
    )


def _setup(
    range_setting: str = "MELEE",
    distance: float = 400.0,
    weapons: list[Weapon] | None = None,
) -> tuple[BattleSimulator, MobileSuit, MobileSuit, dict]:
    """敵の方を向いた自機と、`distance` 離れた動かない敵を置く."""
    player = _unit(
        "Player",
        _CENTER,
        weapons if weapons is not None else [_saber(), _rifle()],
        range_setting,
    )
    enemy = _unit("Enemy", _CENTER + distance, [_rifle()], "RANGED")
    sim = BattleSimulator(player, [enemy])
    sim.obstacles = []
    sim.map_bounds = (0.0, 2 * _CENTER)
    sim.team_detected_units["Player"].add(enemy.id)
    resources = sim.unit_resources[str(player.id)]
    resources["velocity_vec"] = np.array([80.0, 0.0, 0.0])
    resources["movement_heading_deg"] = 0.0
    resources["body_heading_deg"] = 0.0
    return sim, player, enemy, resources


def _decide(
    sim: BattleSimulator, unit: MobileSuit, enemy: MobileSuit, strategy="AGGRESSIVE"
) -> str:
    action = sim._decide_action(unit, dict(_ATTACK), strategy, enemy, {})
    sim.unit_resources[str(unit.id)]["current_action"] = action
    return action


def _advance(sim: BattleSimulator, unit: MobileSuit, enemy: MobileSuit) -> str:
    """自機だけを 1 ステップ動かし、選んだ行動を返す."""
    resources = sim.unit_resources[str(unit.id)]
    step = resources.get("step")
    if step is None or not step.is_committed:
        _decide(sim, unit, enemy)
    sim._update_body_heading(unit, 0.1)
    sim._action_phase(unit, 0.1)
    sim._refresh_phase(0.1)
    sim.elapsed_time += 0.1
    sim._step_count += 1
    return str(resources["current_action"])


def _logs(sim: BattleSimulator, action_type: str) -> list:
    return [log for log in sim.logs if log.action_type == action_type]


# ---------------------------------------------------------------------------
# 1. 格闘への突入
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("saber_range, distance", [(60.0, 300.0), (150.0, 400.0)])
def test_melee_unit_charges_and_slashes(saber_range: float, distance: float) -> None:
    """射撃武器も持つ格闘狙いの機体が、射程内の敵へブーストで詰めて斬ること."""
    sim, unit, enemy, resources = _setup(
        distance=distance, weapons=[_saber(saber_range), _rifle()]
    )
    top_speed = 0.0
    for _ in range(50):
        _advance(sim, unit, enemy)
        if resources["is_boosting"]:
            top_speed = max(top_speed, float(np.linalg.norm(resources["velocity_vec"])))
        if any(log.weapon_id == "saber" for log in sim.logs):
            break

    assert len(_logs(sim, "BOOST_START")) == 1
    assert top_speed > unit.max_speed * 1.3
    (end,) = _logs(sim, "BOOST_END")
    assert end.details["reason"].startswith("格闘の間合い")
    gap = enemy.position.x - end.position_snapshot.x
    assert gap <= min(MELEE_LUNGE_REACH, saber_range)
    assert any(log.weapon_id == "saber" for log in sim.logs)
    assert not _logs(sim, "WEAPON_SWITCH_START")


def test_unit_without_usable_ranged_weapon_charges() -> None:
    """使える射撃武器が無ければ、BALANCED でも突入すること."""
    sim, unit, enemy, resources = _setup(
        "BALANCED", weapons=[_saber(), _rifle(max_ammo=5)]
    )
    assert _decide(sim, unit, enemy) == "ATTACK"
    resources["weapon_states"]["rifle"]["current_ammo"] = 0
    assert _decide(sim, unit, enemy) == "ENGAGE_MELEE"


# ---------------------------------------------------------------------------
# 2. 突入しない条件
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("range_setting", ["RANGED", "FLEE"])
def test_ranged_settings_never_boost_into_melee(range_setting: str) -> None:
    """RANGED と FLEE は、どの距離でも格闘へ突入しないこと."""
    for distance in (160.0, 300.0, 399.0):
        sim, unit, enemy, _ = _setup(range_setting, distance)
        for _ in range(30):
            assert _advance(sim, unit, enemy) != "ENGAGE_MELEE"
        assert not _logs(sim, "BOOST_START")


@pytest.mark.parametrize(
    "distance", [MELEE_LUNGE_REACH - 1.0, DASH_TRIGGER_DISTANCE + 1.0]
)
def test_no_charge_outside_trigger_distance(distance: float) -> None:
    """踏み込みが届く距離と、発動距離より遠い相手へは突入しないこと."""
    sim, unit, enemy, _ = _setup(distance=distance, weapons=[_saber()])
    assert _decide(sim, unit, enemy) == "ATTACK"


def test_no_charge_while_ranged_is_preferred() -> None:
    """仕切り直しの後の射撃優先の間は突入しないこと."""
    sim, unit, enemy, resources = _setup()
    resources["ranged_preference_until"] = 1.0
    assert _decide(sim, unit, enemy) == "ATTACK"
    sim.elapsed_time = 1.0
    assert _decide(sim, unit, enemy) == "ENGAGE_MELEE"


@pytest.mark.parametrize(
    "key", ["boost_cooldown_remaining", "weapon_switch_lock_remaining_sec"]
)
def test_no_charge_while_waiting(key: str) -> None:
    """ブーストの再使用待ちと、武装の持ち替えの間は突入しないこと."""
    sim, unit, enemy, resources = _setup()
    resources[key] = 0.1
    assert _decide(sim, unit, enemy) == "ATTACK"


def test_charge_keeps_en_for_an_attack() -> None:
    """最長まで使っても射撃 1 回分の EN が残るときだけ突入すること."""
    sim, unit, enemy, resources = _setup(weapons=[_saber(), _rifle(en_cost=100)])
    needed = unit.boost_en_cost * unit.boost_max_duration + 100
    resources["current_en"] = needed - 1
    assert _decide(sim, unit, enemy) == "ATTACK"
    resources["current_en"] = needed
    assert _decide(sim, unit, enemy) == "ENGAGE_MELEE"


def test_no_charge_until_heading_to_target() -> None:
    """移動の向きが敵の方を向くまで突入しないこと."""
    sim, unit, enemy, resources = _setup()
    resources["movement_heading_deg"] = DASH_START_MAX_ANGLE_DEG + 1.0
    assert _decide(sim, unit, enemy) == "ATTACK"


@pytest.mark.parametrize("strategy", ["DEFENSIVE", "SNIPER", "RETREAT"])
def test_no_charge_in_passive_strategies(strategy: str) -> None:
    """攻める戦略モードでなければ突入しないこと."""
    sim, unit, enemy, _ = _setup()
    assert _decide(sim, unit, enemy, strategy) == "ATTACK"


def test_rear_role_does_not_dash(monkeypatch: pytest.MonkeyPatch) -> None:
    """小隊の後衛は、間合いを詰めるブーストを使わないこと."""
    sim, unit, enemy, _ = _setup()
    monkeypatch.setattr(sim, "unit_role", lambda _unit: UNIT_ROLE_SUPPORT)
    assert _decide(sim, unit, enemy) == "ATTACK"


# ---------------------------------------------------------------------------
# 3. 射程までの接近
# ---------------------------------------------------------------------------


def test_ranged_unit_dashes_until_in_range() -> None:
    """射程の外からブーストで近づき、射程に入ったら終えること."""
    start = _RIFLE_RANGE + RANGED_DASH_MARGIN + 50.0
    sim, unit, enemy, _ = _setup("RANGED", start, weapons=[_rifle()])
    assert _advance(sim, unit, enemy) == "BOOST_DASH"
    for _ in range(30):
        _advance(sim, unit, enemy)

    assert len(_logs(sim, "BOOST_START")) == 1
    (end,) = _logs(sim, "BOOST_END")
    gap = enemy.position.x - end.position_snapshot.x
    assert _RIFLE_RANGE - 20.0 <= gap <= _RIFLE_RANGE


def test_ranged_unit_does_not_dash_near_range_limit() -> None:
    """射程の境目では、短いブーストを使わないこと."""
    distance = _RIFLE_RANGE + RANGED_DASH_MARGIN - 1.0
    sim, unit, enemy, _ = _setup("RANGED", distance, weapons=[_rifle()])
    assert _decide(sim, unit, enemy) == "ATTACK"


# ---------------------------------------------------------------------------
# 4. 突入中の相手の固定と、ブーストの終了
# ---------------------------------------------------------------------------


def test_charge_keeps_target_until_destroyed(monkeypatch: pytest.MonkeyPatch) -> None:
    """突入中は別の敵が優先されても相手を変えず、撃破されたら選び直すこと."""
    sim, unit, enemy, _ = _setup()
    _advance(sim, unit, enemy)
    other = _unit("Other", _CENTER - 200.0, [_rifle()], "RANGED")
    monkeypatch.setattr(sim, "_select_target_fuzzy_uncached", lambda _actor: other)

    assert sim._select_target_fuzzy(unit) is enemy
    enemy.current_hp = 0
    assert sim._select_target_fuzzy(unit) is other


@pytest.mark.parametrize("action", ["ATTACK", "MOVE", "HIT_AND_AWAY"])
def test_boost_ends_when_action_changes(action: str) -> None:
    """ブーストを使わない行動に変わったら、ブーストを終えること."""
    sim, unit, _enemy, resources = _setup()
    resources["is_boosting"] = True
    resources["current_action"] = action
    sim._action_phase(unit, 0.1)
    assert resources["is_boosting"] is False
    assert resources["boost_cooldown_remaining"] == unit.boost_cooldown
    assert len(_logs(sim, "BOOST_END")) == 1


def test_boost_times_out_while_switching_weapons() -> None:
    """武装の持ち替え中でも、最長の時間でブーストを終えること."""
    sim, unit, _enemy, resources = _setup()
    resources["is_boosting"] = True
    resources["current_action"] = "ENGAGE_MELEE"
    resources["boost_elapsed"] = unit.boost_max_duration
    resources["weapon_switch_lock_remaining_sec"] = 1.0
    sim._action_phase(unit, 0.1)
    assert resources["is_boosting"] is False


def test_speed_returns_to_max_speed_after_boost() -> None:
    """ブーストを終えた後は、減速度で最高速度まで落ちること."""
    sim, unit, _enemy, resources = _setup()
    resources["velocity_vec"] = np.array([160.0, 0.0, 0.0])
    speeds = []
    for _ in range(20):
        sim._apply_inertia(unit, np.array([1.0, 0.0, 0.0]), 0.1)
        speeds.append(float(np.linalg.norm(resources["velocity_vec"])))
    assert speeds[0] == pytest.approx(160.0 - unit.deceleration * 0.1)
    assert speeds[-1] == pytest.approx(unit.max_speed, abs=unit.deceleration * 0.1)
