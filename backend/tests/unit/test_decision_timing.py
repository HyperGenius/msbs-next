"""行動とターゲットの判断の間隔のテスト.

検証項目:
    1. 間隔が REF で決まり、下限より短くならないこと
    2. 間隔の間は行動とターゲットを続け、時刻が来たら判断し直すこと
    3. 撃破・見失い・被弾・格闘の間合いへの侵入・ブーストの終了では、待たずに判断し直すこと
    4. 機体ごとに判断の時刻がずれること
"""

from __future__ import annotations

import pytest

from app.engine.calculator import PilotStats, calculate_decision_interval_sec
from app.engine.constants import (
    DECISION_INTERVAL_BASE_SEC,
    DECISION_INTERVAL_MIN_SEC,
    MELEE_LUNGE_REACH,
)
from app.engine.simulation import BattleSimulator
from app.models.models import MobileSuit, Vector3, Weapon

_MAX_REF = 20


def _weapon(is_melee: bool = False) -> Weapon:
    return Weapon(
        id="saber" if is_melee else "rifle",
        name="Beam Saber" if is_melee else "Rifle",
        power=1,
        range=200.0 if is_melee else 600.0,
        accuracy=50,
        is_melee=is_melee,
        weapon_type="MELEE" if is_melee else "RANGED",
    )


def _unit(name: str, x: float, *, is_melee: bool = False) -> MobileSuit:
    return MobileSuit(
        name=name,
        max_hp=1000,
        current_hp=1000,
        armor=0,
        mobility=1.0,
        position=Vector3(x=x, y=0, z=0),
        weapons=[_weapon(is_melee)],
        side="PLAYER" if name == "Player" else "ENEMY",
        team_id="PLAYER" if name == "Player" else "ENEMY",
        sensor_range=3000,
        tactics={"priority": "CLOSEST", "range": "BALANCED"},
    )


def _setup(
    ref: int = 0, *, melee_enemies: bool = False
) -> tuple[BattleSimulator, MobileSuit, MobileSuit, MobileSuit]:
    """自機と、400m・500m 先の発見済みの敵を置き、最初の判断を済ませる."""
    player = _unit("Player", 0.0)
    near = _unit("Near", 400.0, is_melee=melee_enemies)
    far = _unit("Far", 500.0, is_melee=melee_enemies)
    sim = BattleSimulator(player, [near, far], player_pilot_stats=PilotStats(ref=ref))
    sim.team_detected_units["PLAYER"].update({near.id, far.id})
    sim._ai_decision_phase(player)
    state = sim.unit_resources[str(player.id)]["decision"]
    assert state.target_id == near.id
    # 機体ごとのずれを消して、間隔だけを調べる。
    state.next_at = sim.elapsed_time + calculate_decision_interval_sec(ref)
    return sim, player, near, far


def _tick(sim: BattleSimulator, unit: MobileSuit) -> bool:
    """時刻を 1 ステップ進めて判断の処理を呼び、判断し直したかを返す."""
    sim.elapsed_time += 0.1
    sim._step_count += 1
    before = _decision_count(sim, unit)
    sim._ai_decision_phase(unit)
    return _decision_count(sim, unit) > before


def _decision_count(sim: BattleSimulator, unit: MobileSuit) -> int:
    return sum(
        log.action_type == "AI_DECISION" and log.actor_id == unit.id for log in sim.logs
    )


def test_interval_shortens_with_ref_down_to_minimum() -> None:
    """REF が高いほど短く、下限で止まる."""
    assert calculate_decision_interval_sec(0) == DECISION_INTERVAL_BASE_SEC
    values = [calculate_decision_interval_sec(ref) for ref in range(_MAX_REF + 1)]
    assert values == sorted(values, reverse=True)
    assert len(set(values)) == len(values)
    assert calculate_decision_interval_sec(_MAX_REF) == DECISION_INTERVAL_MIN_SEC
    assert calculate_decision_interval_sec(100) == DECISION_INTERVAL_MIN_SEC


def test_high_ref_decides_every_step() -> None:
    """REF が高いパイロットは毎ステップ判断する."""
    sim, player, _, _ = _setup(ref=_MAX_REF)
    assert all(_tick(sim, player) for _ in range(20))


def test_low_ref_holds_decision_until_due() -> None:
    """間隔の間は、より近い敵が現れても行動とターゲットを続ける."""
    sim, player, near, far = _setup(ref=0)
    resources = sim.unit_resources[str(player.id)]
    action = resources["current_action"]
    far.position = Vector3(x=200.0, y=0, z=0)

    for _ in range(2):
        assert not _tick(sim, player)
        assert resources["current_action"] == action
        assert sim._select_target_fuzzy(player) is near

    assert _tick(sim, player)
    assert sim._select_target_fuzzy(player) is far


@pytest.mark.parametrize(("ref", "expected"), [(0, 20), (5, 24), (10, 30)])
def test_each_ref_point_changes_average_interval(ref: int, expected: int) -> None:
    """ステップの長さで割り切れない間隔でも、平均の間隔は REF のとおりになる."""
    sim, player, _, _ = _setup(ref=ref)
    decisions = sum(_tick(sim, player) for _ in range(60))
    assert decisions == pytest.approx(expected, abs=1)


def test_redecides_when_target_is_destroyed() -> None:
    """ターゲットが撃破されたら、次のステップで別の敵を選ぶ."""
    sim, player, near, far = _setup()
    near.current_hp = 0
    assert _tick(sim, player)
    assert sim._select_target_fuzzy(player) is far


def test_redecides_when_target_is_lost() -> None:
    """ターゲットを見失ったら、次のステップで別の敵を選ぶ."""
    sim, player, near, far = _setup()
    sim.team_detected_units["PLAYER"].discard(near.id)
    assert _tick(sim, player)
    assert sim._select_target_fuzzy(player) is far


@pytest.mark.parametrize(("damage", "redecides"), [(10, True), (0, False)])
def test_redecides_when_damaged(damage: int, redecides: bool) -> None:
    """被弾したら判断し直す。外れた攻撃では判断し直さない."""
    sim, player, near, _ = _setup()
    sim._record_attack_exchange(near, player, damage)
    assert _tick(sim, player) is redecides


def test_redecides_when_enemy_enters_melee_reach() -> None:
    """格闘武器を持つ敵が間合いに入ったときだけ判断し直し、居続ける間は間隔に従う."""
    sim, player, _, far = _setup(melee_enemies=True)
    far.position = Vector3(x=MELEE_LUNGE_REACH - 10.0, y=0, z=0)
    assert _tick(sim, player)
    assert not _tick(sim, player)


def test_ranged_enemy_nearby_does_not_interrupt() -> None:
    """格闘武器を持たない敵が近づいても、間隔を待つ."""
    sim, player, _, far = _setup()
    far.position = Vector3(x=MELEE_LUNGE_REACH - 10.0, y=0, z=0)
    assert not _tick(sim, player)


def test_redecides_when_boost_ends() -> None:
    """ブーストが終わったら、突入の行動を続けずに判断し直す."""
    sim, player, _, _ = _setup()
    sim._start_boost(player)
    sim._end_boost(player, "test")
    assert _tick(sim, player)


def test_decides_immediately_after_finding_enemy() -> None:
    """発見済みの敵がいなくなると間隔を空けず、見つけたらすぐ判断する."""
    sim, player, near, far = _setup()
    sim.team_detected_units["PLAYER"].clear()
    _tick(sim, player)
    assert sim.unit_resources[str(player.id)]["decision"] is None
    sim.team_detected_units["PLAYER"].add(near.id)
    assert _tick(sim, player)


def test_first_decision_timing_differs_between_units() -> None:
    """同時に敵を見つけた機体でも、次に判断する時刻がずれる."""
    player = _unit("Player", 0.0)
    enemies = [_unit(f"Enemy{i}", 400.0 + i * 10.0) for i in range(5)]
    sim = BattleSimulator(player, enemies)
    sim.team_detected_units["ENEMY"].add(player.id)
    for enemy in enemies:
        sim._ai_decision_phase(enemy)
    next_times = {
        round(sim.unit_resources[str(e.id)]["decision"].next_at, 6) for e in enemies
    }
    assert len(next_times) == len(enemies)
