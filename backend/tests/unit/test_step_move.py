"""回避ステップ・踏み込み・バックステップのテスト.

検証項目:
    1. 回避ステップの条件（EN・再使用待ち・確率・ブースト中など）と、向きの選び方
    2. 移動先に機体・障害物・境界があるときの、短いステップと取りやめ
    3. 動作中の割り込み、着地点の予約
    4. 踏み込み → 斬る → 離脱の一続きの動き
    5. ログ（空き率・速度）と再現性
    6. 空き率による命中率の補正と、引き撃ち中の弱め
"""

from __future__ import annotations

import random
import uuid
from unittest.mock import patch

import numpy as np
import pytest

from app.engine import melee_clash, rng, step_move
from app.engine.calculator import calculate_step_chance
from app.engine.combat import _part_hit_rng
from app.engine.constants import (
    MELEE_LUNGE_REACH,
    OBSTACLE_MIN_CLEARANCE,
    STEP_BASE_CHANCE,
    STEP_CHANCE_MAX,
    STEP_COOLDOWN_SEC,
    STEP_DISTANCE,
    STEP_DURATION_SEC,
    STEP_EN_COST,
    STEP_HIT_REDUCTION,
    STEP_KITING_EFFECT,
    STEP_UNIT_GAP,
)
from app.engine.simulation import BattleSimulator
from app.engine.step_move import distance_to_circle
from app.models.models import MobileSuit, Obstacle, Vector3, Weapon

_DT = 0.1
_CENTER = 1000.0
_MAP = (0.0, 2000.0)


@pytest.fixture(autouse=True)
def _always_step(monkeypatch: pytest.MonkeyPatch) -> None:
    """条件がそろえば必ずステップし、鍔迫り合いは起こさない."""
    monkeypatch.setattr(step_move, "calculate_step_chance", lambda _ref: 1.0)
    monkeypatch.setattr(melee_clash, "MELEE_CLASH_CHANCE", 0.0)


def _rifle() -> Weapon:
    return Weapon(id="rifle", name="Rifle", power=1, range=600, accuracy=50)


def _saber() -> Weapon:
    return Weapon(
        id="saber",
        name="Beam Saber",
        power=1,
        range=150,
        accuracy=85,
        optimal_range=100.0,
        is_melee=True,
        weapon_type="MELEE",
        cooldown_sec=2.0,
    )


def _unit(
    side: str, x: float, z: float = _CENTER, weapon: Weapon | None = None
) -> MobileSuit:
    return MobileSuit(
        name=side,
        max_hp=100000,
        current_hp=100000,
        position=Vector3(x=x, y=0, z=z),
        side=side,
        team_id=f"{side}_TEAM",
        weapons=[weapon or _rifle()],
        max_en=1000,
        en_recovery=0,
        sensor_range=2000,
    )


def _sim(
    distance: float = 200.0,
    others: list[MobileSuit] | None = None,
    obstacles: list[Obstacle] | None = None,
    weapon: Weapon | None = None,
) -> tuple[BattleSimulator, MobileSuit, MobileSuit]:
    """中央の自機と、その西 `distance` m の敵を作る. 自機は西を向く.

    自機の後ろは東（+x）、左は南（+z）、右は北（-z）になる。
    """
    player = _unit("PLAYER", _CENTER, weapon=weapon)
    enemy = _unit("ENEMY", _CENTER - distance)
    sim = BattleSimulator(player, [enemy, *(others or [])], obstacles=obstacles)
    sim.map_bounds = _MAP
    for team in sim.team_detected_units:
        sim.team_detected_units[team] = {u.id for u in sim.units if u.team_id != team}
    sim.unit_resources[str(player.id)]["body_heading_deg"] = 180.0
    return sim, player, enemy


def _attack_player(sim: BattleSimulator, attacker: MobileSuit) -> None:
    """敵の射撃を自機へ 1 回撃つ. 射撃弧の判定は通す."""
    pos = attacker.position.to_numpy()
    distance = float(np.linalg.norm(sim.player.position.to_numpy() - pos))
    with patch.object(sim, "_is_fire_arc_blocked", return_value=False):
        assert sim._process_attack(
            attacker, sim.player, distance, pos, attacker.weapons[0]
        )


def _step_of(sim: BattleSimulator, unit: MobileSuit) -> step_move.StepMotion | None:
    return sim.unit_resources[str(unit.id)]["step"]


def _logs(sim: BattleSimulator, action_type: str) -> list:
    return [log for log in sim.logs if log.action_type == action_type]


def _advance(sim: BattleSimulator, unit: MobileSuit, steps: int = 4) -> None:
    """`unit` のステップだけを進め、終わらせる."""
    for _ in range(steps):
        sim._advance_step(unit, _DT)
        sim.elapsed_time += _DT


def _moved(unit: MobileSuit) -> float:
    return float(np.hypot(unit.position.x - _CENTER, unit.position.z - _CENTER))


def _posts(*directions: tuple[float, float], gap: float) -> list[Obstacle]:
    """自機から各方向へ `gap` m 動くと止まる位置に、隣の方向を塞がない細い障害物を置く."""
    radius = 1.0
    reach = gap + radius + OBSTACLE_MIN_CLEARANCE
    return [
        Obstacle(
            obstacle_id=f"o{i}",
            position=Vector3(x=_CENTER + dx * reach, y=0, z=_CENTER + dz * reach),
            radius=radius,
        )
        for i, (dx, dz) in enumerate(directions)
    ]


def _wall(*directions: tuple[float, float], gap: float) -> list[MobileSuit]:
    """自機から各方向へ `gap` m 動くと止まる位置に、友軍を置く."""
    reach = gap + STEP_UNIT_GAP
    return [
        _unit("PLAYER", _CENTER + dx * reach, _CENTER + dz * reach)
        for dx, dz in directions
    ]


_D = 2**-0.5
_LEFT, _RIGHT = (0.0, 1.0), (0.0, -1.0)
_BACK_LEFT, _BACK_RIGHT = (_D, _D), (_D, -_D)
_ALL = (_LEFT, _RIGHT, _BACK_LEFT, _BACK_RIGHT)


# ---------------------------------------------------------------------------
# 1. 条件と向き
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("hits", [True, False])
def test_targeted_unit_steps_full_distance_even_when_hit(hits: bool) -> None:
    """狙われた機体は、命中しても外れても 50m 動き、EN と再使用待ちを消費すること."""
    sim, player, enemy = _sim()
    _shoot(sim, enemy, roll=0.0 if hits else 100.0)
    assert (player.current_hp < 100000) == hits
    # 位置が変わるのは命中判定の後、自分の行動から。
    assert _moved(player) == 0.0
    resources = sim.unit_resources[str(player.id)]
    assert resources["current_en"] == 1000 - STEP_EN_COST
    assert resources["step_cooldown_until"] == pytest.approx(STEP_COOLDOWN_SEC)

    _advance(sim, player, round(STEP_DURATION_SEC / _DT))
    assert _moved(player) == pytest.approx(STEP_DISTANCE)


def test_step_advances_during_normal_simulation() -> None:
    """`step()` を進めるだけで、ステップの開始から着地までのログがそろうこと."""
    sim, player, enemy = _sim()
    _attack_player(sim, enemy)
    for _ in range(5):
        sim.step(_DT)
    start = next(log for log in _logs(sim, "STEP") if log.actor_id == player.id)
    end = next(log for log in _logs(sim, "STEP_END") if log.actor_id == player.id)
    assert end.timestamp - start.timestamp == pytest.approx(STEP_DURATION_SEC)
    assert not end.details["interrupted"]


@pytest.mark.parametrize(
    "override",
    [
        {"current_en": STEP_EN_COST - 1},
        {"step_cooldown_until": 1.0},
        {"is_boosting": True},
        {"knockback": object()},
        {"status": "RETREATED"},
    ],
)
def test_does_not_step_when_unavailable(override: dict) -> None:
    """EN 不足・再使用待ち・ブースト中・押し離し中・撤退済みではステップしないこと."""
    sim, player, enemy = _sim()
    sim.unit_resources[str(player.id)].update(override)
    assert sim._plan_evasive_step(player, enemy) is None
    assert not _logs(sim, "STEP_BLOCKED")


def test_does_not_step_when_roll_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    """確率に外れたらステップしないこと."""
    monkeypatch.setattr(step_move, "calculate_step_chance", lambda _ref: 0.0)
    sim, player, enemy = _sim()
    assert sim._plan_evasive_step(player, enemy) is None


def test_step_chance_rises_with_ref_up_to_limit() -> None:
    """確率は REF で上がり、上限で止まること."""
    assert calculate_step_chance(0) == STEP_BASE_CHANCE
    assert calculate_step_chance(5) > STEP_BASE_CHANCE
    assert calculate_step_chance(1000) == STEP_CHANCE_MAX


def test_destroyed_unit_does_not_step() -> None:
    """命中で撃破された機体はステップしないこと."""
    sim, player, enemy = _sim()
    player.current_hp = 1
    enemy.weapons[0].power = 1000
    _shoot(sim, enemy, roll=0.0)
    assert player.current_hp == 0
    assert _step_of(sim, player) is None


@pytest.mark.parametrize(
    ("open_direction", "name"),
    [
        (_LEFT, "LEFT"),
        (_RIGHT, "RIGHT"),
        (_BACK_LEFT, "BACK_LEFT"),
        (_BACK_RIGHT, "BACK_RIGHT"),
    ],
)
def test_chooses_most_open_direction(
    open_direction: tuple[float, float], name: str
) -> None:
    """最も空いている向きを選び、相手を向いた機体から見た左右の名前を付けること."""
    posts = _posts(*(d for d in _ALL if d != open_direction), gap=15.0)
    sim, player, enemy = _sim(obstacles=posts)
    plan = sim._plan_evasive_step(player, enemy)
    assert plan is not None
    assert plan.direction_name == name
    assert plan.direction[0] == pytest.approx(open_direction[0], abs=1e-9)
    assert plan.direction[2] == pytest.approx(open_direction[1], abs=1e-9)


# ---------------------------------------------------------------------------
# 2. 塞がっているとき
# ---------------------------------------------------------------------------


def _blockers(kind: str, gap: float) -> dict:
    """4 方向すべてで、`gap` m 動くと止まるようにする `_sim()` の引数を返す."""
    if kind in ("ally", "enemy"):
        units = _wall(*_ALL, gap=gap)
        if kind == "enemy":
            for unit in units:
                unit.side, unit.team_id = "ENEMY", "ENEMY_TEAM"
        return {"others": units}
    return {"obstacles": _posts(*_ALL, gap=gap)}


@pytest.mark.parametrize("kind", ["ally", "enemy", "obstacle"])
def test_short_step_stops_in_front_of_blocker(kind: str) -> None:
    """空き率 40〜99% では、機体や障害物の手前で止まる短いステップになること."""
    sim, player, enemy = _sim(**_blockers(kind, gap=30.0))
    _attack_player(sim, enemy)
    _advance(sim, player)
    log = _logs(sim, "STEP")[0]
    assert log.details["open_ratio"] == pytest.approx(0.6, abs=0.01)
    # 短くても、かかる時間は変えない。
    assert log.details["duration_sec"] == pytest.approx(STEP_DURATION_SEC)
    assert _moved(player) == pytest.approx(30.0, abs=0.1)


@pytest.mark.parametrize("kind", ["ally", "enemy", "obstacle"])
def test_no_step_when_every_direction_is_blocked(kind: str) -> None:
    """全方向が 40% 未満ならステップせず、消費もせず、空き率だけ残すこと."""
    sim, player, enemy = _sim(**_blockers(kind, gap=15.0))
    _attack_player(sim, enemy)
    _advance(sim, player)
    resources = sim.unit_resources[str(player.id)]
    assert _moved(player) == 0.0
    assert resources["current_en"] == 1000
    assert resources["step_cooldown_until"] == 0.0
    blocked = _logs(sim, "STEP_BLOCKED")
    assert len(blocked) == 1
    assert blocked[0].details["step"] == "EVADE"
    assert blocked[0].details["open_ratio"] == pytest.approx(0.3, abs=0.01)


@pytest.mark.parametrize(("margin", "moved"), [(30.0, 30.0), (15.0, 0.0), (-20.0, 0.0)])
def test_map_boundary_blocks_like_a_unit(margin: float, moved: float) -> None:
    """境界も機体と同じ扱いで、境界の外にいても外へは動かないこと."""
    # 右を境界、左と左後ろを障害物で塞ぐ。右後ろは右より先に障害物に当たる。
    posts = _posts(_LEFT, _BACK_LEFT, _BACK_RIGHT, gap=15.0)
    sim, player, enemy = _sim(obstacles=posts)
    sim.map_bounds = (_CENTER - margin, 2000.0)
    _attack_player(sim, enemy)
    _advance(sim, player)
    assert _moved(player) == pytest.approx(moved)


def test_unit_inside_gap_can_only_move_away() -> None:
    """すでに 30m より近い相手からは、離れる向きだけ動けること."""
    pos = np.array([0.0, 0.0, 0.0])
    center = np.array([20.0, 0.0, 0.0])
    toward, side = np.array([1.0, 0.0, 0.0]), np.array([0.0, 0.0, 1.0])
    assert distance_to_circle(pos, toward, center, STEP_UNIT_GAP) == 0.0
    assert distance_to_circle(pos, side, center, STEP_UNIT_GAP) == np.inf
    assert distance_to_circle(pos, -toward, center, STEP_UNIT_GAP) == np.inf


@pytest.mark.parametrize("state", ["destroyed", "retreated"])
def test_units_that_left_the_field_do_not_block(state: str) -> None:
    """撃破・撤退した機体は、道を塞がないこと."""
    others = _wall(*_ALL, gap=1.0)
    sim, player, enemy = _sim(others=others)
    for unit in others:
        if state == "destroyed":
            unit.current_hp = 0
        else:
            sim.unit_resources[str(unit.id)]["status"] = "RETREATED"
    plan = sim._plan_evasive_step(player, enemy)
    assert plan is not None
    assert plan.open_ratio == 1.0


# ---------------------------------------------------------------------------
# 3. 割り込みと予約
# ---------------------------------------------------------------------------


def test_step_is_cut_short_when_another_unit_cuts_in() -> None:
    """動作中に別の機体が割り込んだら、手前で止まって残りを打ち切ること."""
    ally = _unit("PLAYER", 100.0, 100.0)
    sim, player, enemy = _sim(others=[ally])
    _attack_player(sim, enemy)
    step = _step_of(sim, player)
    assert step is not None
    sim._advance_step(player, _DT)
    moved = _moved(player)
    ally.position = Vector3.from_numpy(
        player.position.to_numpy() + step.plan.direction * (STEP_UNIT_GAP + 5.0)
    )

    assert not sim._advance_step(player, _DT)

    assert _step_of(sim, player) is None
    assert _moved(player) == moved
    gap = np.linalg.norm(player.position.to_numpy() - ally.position.to_numpy())
    assert gap >= STEP_UNIT_GAP
    end = _logs(sim, "STEP_END")[0]
    assert end.details["interrupted"]
    assert end.details["moved_m"] == pytest.approx(moved, abs=0.1)


def test_destination_is_reserved_for_the_first_unit() -> None:
    """先に決めた機体の着地点を、後の機体は埋まっているとみなすこと."""
    ally = _unit("PLAYER", _CENTER, _CENTER + STEP_DISTANCE + STEP_UNIT_GAP + 30.0)
    sim, player, enemy = _sim(others=[ally])
    south, north = np.array([0.0, 0.0, 1.0]), np.array([0.0, 0.0, -1.0])

    plan = step_move.StepPlan("LEFT", south, STEP_DISTANCE, 1.0)
    sim._start_evasive_step(player, enemy, plan)

    assert sim._open_distance(ally, north, STEP_DISTANCE) == pytest.approx(30.0)
    sim._end_step(player)
    assert sim._open_distance(ally, north, STEP_DISTANCE) == STEP_DISTANCE


# ---------------------------------------------------------------------------
# 4. 踏み込み → 斬る → 離脱
# ---------------------------------------------------------------------------


def _run_melee(sim: BattleSimulator, steps: int, action: str = "ATTACK") -> list[float]:
    """自機だけを動かし、毎ステップの移動距離を返す."""
    sim.unit_resources[str(sim.player.id)]["current_action"] = action
    travels = []
    for _ in range(steps):
        before = sim.player.position.to_numpy()
        sim._action_phase(sim.player, _DT)
        travels.append(float(np.linalg.norm(sim.player.position.to_numpy() - before)))
        sim.elapsed_time += _DT
    return travels


@pytest.mark.parametrize("action", ["ATTACK", "ENGAGE_MELEE"])
def test_lunge_slash_backstep_without_teleport(action: str) -> None:
    """踏み込んで斬り、瞬間移動せずにバックステップで離れること."""
    sim, player, enemy = _sim(distance=90.0, weapon=_saber())
    travels = _run_melee(sim, 8, action)

    kinds = [
        (log.action_type, (log.details or {}).get("step"))
        for log in sim.logs
        if log.actor_id == player.id
        and log.action_type not in ("TARGET_SELECTION", "MELEE_COMBO")
    ]
    attack = next(k for k, _ in kinds if k in ("ATTACK", "MISS"))
    assert kinds[:5] == [
        ("STEP", "LUNGE"),
        ("STEP_END", "LUNGE"),
        (attack, None),
        ("STEP", "BACKSTEP"),
        ("STEP_END", "BACKSTEP"),
    ]
    slash = next(log for log in sim.logs if log.action_type == attack)
    assert slash.position_snapshot.x == pytest.approx(enemy.position.x + STEP_UNIT_GAP)
    assert max(travels) <= STEP_DISTANCE / STEP_DURATION_SEC * _DT + 1e-6
    landed = next(
        log for log in _logs(sim, "STEP_END") if log.details["step"] == "BACKSTEP"
    )
    assert landed.position_snapshot.x == pytest.approx(
        enemy.position.x + STEP_UNIT_GAP + STEP_DISTANCE
    )


def test_lunge_leads_a_retreating_target() -> None:
    """下がる相手にも、着くころに斬る間合いになるよう踏み込むこと."""
    sim, player, enemy = _sim(distance=90.0, weapon=_saber())
    velocity = np.array([-50.0, 0.0, 0.0])
    sim.unit_resources[str(enemy.id)]["velocity_vec"] = velocity
    assert sim._start_lunge(player, enemy, "saber")
    step = _step_of(sim, player)
    assert step is not None
    arrival = enemy.position.to_numpy() + velocity * (step.remaining / step.speed)
    gap = float(np.linalg.norm(step.destination - arrival))
    assert gap == pytest.approx(STEP_UNIT_GAP, abs=0.5)


def test_action_is_not_reselected_during_maneuver() -> None:
    """踏み込みから離脱までは、行動を選び直さないこと."""
    sim, player, _ = _sim(distance=90.0, weapon=_saber())
    _run_melee(sim, 1)
    resources = sim.unit_resources[str(player.id)]
    resources["current_action"] = "MARKER"
    sim._ai_decision_phase(player)
    assert resources["current_action"] == "MARKER"


def test_no_lunge_beyond_reach_or_while_cooling_down() -> None:
    """遠すぎるときと再使用待ちの間は、踏み込まないこと."""
    sim, player, enemy = _sim(distance=MELEE_LUNGE_REACH + 5.0, weapon=_saber())
    saber = player.weapons[0]
    saber.range = distance = MELEE_LUNGE_REACH + 5.0
    assert not sim._try_melee_maneuver(player, enemy, saber, distance, _DT)
    enemy.position = Vector3(x=_CENTER - 90.0, y=0, z=_CENTER)
    state = sim._get_or_init_weapon_state(saber, sim.unit_resources[str(player.id)])
    state["cooldown_remaining_sec"] = 1.0
    assert not sim._try_melee_maneuver(player, enemy, saber, 90.0, _DT)


def test_backstep_uses_diagonal_when_back_is_blocked() -> None:
    """真後ろが塞がっていれば、斜め後ろへ離れること."""
    sim, player, enemy = _sim(
        distance=30.0, obstacles=_posts((1.0, 0.0), gap=15.0), weapon=_saber()
    )
    assert sim._start_backstep(player, enemy)
    step = _step_of(sim, player)
    assert step is not None
    assert step.plan.direction_name in ("BACK_LEFT", "BACK_RIGHT")


def test_stays_when_every_way_back_is_blocked() -> None:
    """後ろも斜め後ろも塞がっていれば、その場に残り、空き率を残すこと."""
    others = _wall((1.0, 0.0), _BACK_LEFT, _BACK_RIGHT, gap=5.0)
    sim, player, enemy = _sim(distance=30.0, others=others, weapon=_saber())
    assert _run_melee(sim, 1) == [0.0]
    blocked = [
        log for log in _logs(sim, "STEP_BLOCKED") if log.details["step"] == "BACKSTEP"
    ]
    assert len(blocked) == 1
    assert blocked[0].details["open_ratio"] < 0.4


def test_clash_cancels_steps(monkeypatch: pytest.MonkeyPatch) -> None:
    """鍔迫り合いになったら、両機のステップを打ち切って押し離しに任せること."""
    monkeypatch.setattr(melee_clash, "MELEE_CLASH_CHANCE", 1.0)
    sim, player, enemy = _sim(distance=80.0, weapon=_saber())
    enemy.weapons = [_saber()]
    assert sim._start_lunge(enemy, player, "saber")
    sim._advance_step(enemy, _DT)
    resources = sim.unit_resources[str(enemy.id)]
    resources.update(current_action="ATTACK", active_weapon_id="saber")
    distance = player.position.x - enemy.position.x
    assert sim._slash_and_backstep(player, enemy, player.weapons[0], _DT)
    assert distance < 80.0
    assert len(_logs(sim, "MELEE_CLASH")) == 1
    for unit in (player, enemy):
        assert _step_of(sim, unit) is None
        assert sim.unit_resources[str(unit.id)]["knockback"] is not None


# ---------------------------------------------------------------------------
# 5. ログと再現性
# ---------------------------------------------------------------------------


def test_logged_velocity_matches_movement() -> None:
    """STEP ログの位置と速度から、着地の位置を求められること."""
    sim, player, enemy = _sim()
    _attack_player(sim, enemy)
    _advance(sim, player)
    start, end = _logs(sim, "STEP")[0], _logs(sim, "STEP_END")[0]
    elapsed = end.timestamp - start.timestamp
    predicted = (
        start.position_snapshot.to_numpy()
        + start.velocity_snapshot.to_numpy() * elapsed
    )
    assert np.allclose(predicted, end.position_snapshot.to_numpy())
    assert start.details["en"] == 1000 - STEP_EN_COST


def _run_seeded(seed: int) -> list[tuple]:
    random.seed(seed)
    _part_hit_rng.seed(seed)
    rng.seed_numpy_rngs(seed)
    try:
        units = [
            _unit(side, _CENTER + dx, _CENTER + i * 60.0, weapon)
            for side, dx, weapon in (
                ("PLAYER", 0.0, _saber()),
                ("ENEMY", 150.0, _rifle()),
            )
            for i in range(2)
        ]
        for i, unit in enumerate(units):
            unit.id = uuid.UUID(int=i + 1)
        sim = BattleSimulator(units[0], units[1:])
        for _ in range(200):
            sim.step(_DT)
    finally:
        rng.seed_numpy_rngs(None)
    return [
        (log.timestamp, log.action_type, str(log.actor_id), log.position_snapshot.x)
        for log in sim.logs
    ]


def test_same_seed_gives_same_battle(monkeypatch: pytest.MonkeyPatch) -> None:
    """同じシードなら、同じ結果になること."""
    monkeypatch.setattr(step_move, "calculate_step_chance", calculate_step_chance)
    first = _run_seeded(778)
    assert any(kind == "STEP" for _, kind, _, _ in first)
    assert first == _run_seeded(778)


# ---------------------------------------------------------------------------
# 6. 命中率の補正
# ---------------------------------------------------------------------------


def _plan(open_ratio: float) -> step_move.StepPlan:
    return step_move.StepPlan(
        "LEFT", np.array([0.0, 0.0, 1.0]), STEP_DISTANCE * open_ratio, open_ratio
    )


def _shoot(sim: BattleSimulator, enemy: MobileSuit, roll: float) -> dict | None:
    """補正前の命中率 80%・出目 `roll` で自機を撃ち、攻撃ログの `details` を返す."""
    with (
        patch.object(sim, "_calculate_hit_chance", return_value=(80.0, 0.0, "FRONT")),
        patch("app.engine.combat.random.uniform", return_value=roll),
    ):
        _attack_player(sim, enemy)
    return next(
        log.details for log in reversed(sim.logs) if log.action_type in _ATTACK_LOGS
    )


_ATTACK_LOGS = ("ATTACK", "MISS")


def test_hit_multiplier_falls_as_open_ratio_rises() -> None:
    """空いているほど命中率が下がり、踏まなければ補正が掛からないこと."""
    multipliers = [step_move.step_hit_multiplier(_plan(r)) for r in (0.4, 0.6, 1.0)]
    assert multipliers == sorted(multipliers, reverse=True)
    assert multipliers[-1] == pytest.approx(1.0 - STEP_HIT_REDUCTION)
    assert step_move.step_hit_multiplier(None) == 1.0


def test_hit_multiplier_is_weaker_while_kiting() -> None:
    """引き撃ち中は、命中率を下げる割合が弱まること."""
    assert step_move.step_hit_multiplier(_plan(1.0), is_kiting=True) == pytest.approx(
        1.0 - STEP_HIT_REDUCTION * STEP_KITING_EFFECT
    )


def test_open_step_turns_hit_into_miss() -> None:
    """広い場所では補正で外れ、塞がれていれば同じ出目で当たること."""
    roll = 80.0 * (1.0 - STEP_HIT_REDUCTION / 2.0)
    sim, player, enemy = _sim()
    details = _shoot(sim, enemy, roll)
    assert player.current_hp == player.max_hp
    assert details is not None
    assert details["step_hit_multiplier"] == pytest.approx(1.0 - STEP_HIT_REDUCTION)

    sim, player, enemy = _sim(**_blockers("ally", gap=15.0))
    details = _shoot(sim, enemy, roll)
    assert player.current_hp < player.max_hp
    assert "step_hit_multiplier" not in (details or {})
    # 避けられなかった理由が、当たったログの前に出る。
    kinds = [log.action_type for log in sim.logs]
    assert kinds.index("STEP_BLOCKED") < kinds.index("ATTACK")


def test_step_affects_only_the_attack_it_answers() -> None:
    """ステップの途中に受けた別の攻撃には、補正が掛からないこと."""
    other = _unit("ENEMY", _CENTER - 300.0)
    sim, player, enemy = _sim(others=[other])
    _shoot(sim, enemy, roll=79.0)
    assert _step_of(sim, player) is not None
    assert player.current_hp == player.max_hp
    details = _shoot(sim, other, roll=79.0)
    assert player.current_hp < player.max_hp
    assert "step_hit_multiplier" not in (details or {})


@pytest.mark.parametrize(
    ("override", "weapon", "expected"),
    [
        ({}, None, True),
        ({"movement_heading_deg": 180.0}, None, False),
        ({"fleeing": True}, None, False),
        ({"current_action": "RETREAT"}, None, False),
        ({"current_action": "DISENGAGE"}, None, False),
        ({}, _saber(), False),
    ],
)
def test_kiting_is_shooting_while_backpedaling(
    override: dict, weapon: Weapon | None, expected: bool
) -> None:
    """後退しながら射撃する機体だけを引き撃ちとし、逃げる機体と格闘機を含めないこと."""
    sim, player, _ = _sim(weapon=weapon)
    # 自機は敵（西）を向いているので、東へ動くと後退になる。
    sim.unit_resources[str(player.id)].update(
        {"current_action": "ATTACK", "movement_heading_deg": 0.0, **override}
    )
    assert sim._is_kiting(player) is expected
