"""障害物の回り込みとめり込み防止のテスト."""

import math
from unittest.mock import patch

import numpy as np
import pytest

from app.engine.constants import (
    OBSTACLE_CLEARANCE,
    OBSTACLE_MIN_CLEARANCE,
    POST_MELEE_DISTANCE,
)
from app.engine.obstacle_avoidance import AvoidanceState, passing_clearances
from app.engine.simulation import BattleSimulator
from app.models.models import MobileSuit, Obstacle, RetreatPoint, Vector3, Weapon

_DT = 0.1
_EAST = np.array([1.0, 0.0, 0.0])


def _unit(side: str, x: float, z: float, **kwargs: object) -> MobileSuit:
    return MobileSuit(
        name=side,
        max_hp=1000,
        current_hp=1000,
        position=Vector3(x=x, y=0, z=z),
        side=side,
        team_id=f"{side}_TEAM",
        weapons=[Weapon(id=f"w_{side}", name="Rifle", power=1, range=400, accuracy=50)],
        **kwargs,
    )


def _obstacle(x: float, z: float, radius: float = 100.0) -> Obstacle:
    return Obstacle(
        obstacle_id=f"obs_{x}_{z}", position=Vector3(x=x, y=0, z=z), radius=radius
    )


def _sim(
    obstacles: list[Obstacle],
    start: tuple[float, float] = (500.0, 1000.0),
    goal: tuple[float, float] = (1500.0, 1000.0),
    action: str = "MOVE",
    **kwargs: object,
) -> BattleSimulator:
    """自機を `start`、敵を `goal` に置く."""
    sim = BattleSimulator(
        _unit("PLAYER", *start, **kwargs), [_unit("ENEMY", *goal)], obstacles=obstacles
    )
    sim.map_bounds = (0.0, 2000.0)
    sim.unit_resources[str(sim.player.id)]["current_action"] = action
    return sim


def _advance(sim: BattleSimulator, target: MobileSuit | None = None) -> np.ndarray:
    """自機だけを 1 ステップ動かし、進もうとした向きを返す."""
    direction = sim._calculate_potential_field(
        sim.player, target, sim.retreat_points, _DT
    )
    sim._apply_inertia(sim.player, direction, _DT)
    return direction


def _edge_gap(sim: BattleSimulator) -> float:
    pos = sim.player.position
    return min(
        math.hypot(pos.x - o.position.x, pos.z - o.position.z) - o.radius
        for o in sim.obstacles
    )


def _state(sim: BattleSimulator) -> AvoidanceState | None:
    return sim.unit_resources[str(sim.player.id)].get("obstacle_avoidance")


@pytest.mark.parametrize("offset", [0.0, 1.0, -40.0])
def test_goes_around_single_obstacle_without_stopping(offset: float) -> None:
    """敵との間に障害物があっても、止まらず、左右を変えずに回り込むこと."""
    sim = _sim([_obstacle(1000.0, 1000.0 + offset)])
    sides = set()
    for step in range(200):
        _advance(sim)
        assert _edge_gap(sim) >= 0.0
        if step > 30:
            speed = np.linalg.norm(
                sim.unit_resources[str(sim.player.id)]["velocity_vec"]
            )
            assert speed > 0.9 * sim.player.max_speed
        if (state := _state(sim)) is not None:
            sides.add(state.side)
        if sim.player.position.x > 1200.0:
            break
    assert sim.player.position.x > 1200.0
    assert len(sides) == 1


def test_direction_unchanged_when_path_is_clear() -> None:
    """進む先に障害物が無ければ、向きを変えないこと."""
    sim = _sim([_obstacle(1000.0, 1400.0)])
    direction = sim._steer_around_obstacles(sim.player, _EAST, None)
    np.testing.assert_allclose(direction, _EAST)


def test_starts_turning_earlier_when_fast_or_slow_to_turn() -> None:
    """速いほど、旋回が遅いほど、遠くから曲がり始めること."""
    sim = _sim([_obstacle(1000.0, 1000.0)])
    resources = sim.unit_resources[str(sim.player.id)]
    resources["velocity_vec"] = _EAST * 80.0
    base = sim._obstacle_lookahead(sim.player, resources)
    resources["velocity_vec"] = _EAST * 160.0
    assert sim._obstacle_lookahead(sim.player, resources) > base
    resources["velocity_vec"] = _EAST * 80.0
    sim.player.max_turn_rate = 30.0
    assert sim._obstacle_lookahead(sim.player, resources) > base


def test_wall_of_obstacles_is_passed_on_the_open_side() -> None:
    """通れない並びでは、隙間のある側から抜けること."""
    # z が小さい側へ壁を長く伸ばす。z が大きい側はすぐに抜けられる。
    wall = [_obstacle(1000.0, 1000.0 - 190.0 * i) for i in range(-1, 5)]
    sim = _sim(wall)
    for _ in range(300):
        _advance(sim)
        assert _edge_gap(sim) >= 0.0
        if sim.player.position.x > 1150.0:
            break
    assert sim.player.position.x > 1150.0
    assert sim.player.position.z > 1190.0


def test_does_not_go_around_outside_the_map() -> None:
    """境界との間に隙間が無い側へは回り込まないこと."""
    # 中心が進路より境界側にあるため、曲げる角度だけなら z が小さい側が近い。
    sim = _sim([_obstacle(700.0, 80.0)], start=(550.0, 70.0), goal=(1500.0, 70.0))
    direction = sim._steer_around_obstacles(sim.player, _EAST, None)
    assert direction[2] > 0.0
    sim.map_bounds = (-1000.0, 2000.0)
    sim.unit_resources[str(sim.player.id)]["obstacle_avoidance"] = None
    direction = sim._steer_around_obstacles(sim.player, _EAST, None)
    assert direction[2] < 0.0


def test_keeps_side_until_obstacle_is_passed() -> None:
    """回り込み中は、逆側のほうが近くなっても左右を変えないこと."""
    sim = _sim([_obstacle(1000.0, 1000.0)], start=(850.0, 1000.0))
    resources = sim.unit_resources[str(sim.player.id)]
    for side in (1, -1):
        for tilt in (0.3, -0.3):
            resources["obstacle_avoidance"] = AvoidanceState(
                sim.obstacles[0].obstacle_id, side, side * math.pi / 2
            )
            heading = np.array([math.cos(tilt), 0.0, math.sin(tilt)])
            direction = sim._steer_around_obstacles(sim.player, heading, None)
            assert np.sign(direction[2]) == side
            assert _state(sim).side == side


def test_forgets_side_after_passing() -> None:
    """障害物を抜けたら、選んだ左右を忘れること."""
    sim = _sim([_obstacle(1000.0, 1000.0)], start=(1200.0, 1000.0))
    sim.unit_resources[str(sim.player.id)]["obstacle_avoidance"] = AvoidanceState(
        sim.obstacles[0].obstacle_id, 1, 0.0
    )
    sim._steer_around_obstacles(sim.player, _EAST, None)
    assert _state(sim) is None


def test_picks_side_again_after_half_a_lap() -> None:
    """半周しても抜けられなければ、左右を選び直すこと."""
    sim = _sim([_obstacle(1000.0, 1000.0)], start=(850.0, 1000.0))
    sim.unit_resources[str(sim.player.id)]["obstacle_avoidance"] = AvoidanceState(
        sim.obstacles[0].obstacle_id, 1, math.pi, winding=-math.pi * 0.9
    )
    with patch("app.engine.obstacle_avoidance.random.choice", return_value=-1):
        sim._steer_around_obstacles(sim.player, _EAST, None)
    state = _state(sim)
    assert state is not None
    assert state.side == -1
    assert state.winding == 0.0


@pytest.mark.parametrize(
    ("action", "boosting"),
    [("RETREAT", False), ("BOOST_DASH", True), ("DISENGAGE", False)],
)
def test_avoids_obstacle_in_every_action(action: str, boosting: bool) -> None:
    """撤退・ブースト・仕切り直しでも、障害物の手前から曲がること."""
    sim = _sim([], start=(1000.0, 1000.0), goal=(1300.0, 1000.0), action=action)
    sim.retreat_points = [
        RetreatPoint(position=Vector3(x=1000.0, y=0, z=1900.0), radius=50.0)
    ]
    sim.unit_resources[str(sim.player.id)]["is_boosting"] = boosting
    heading = sim._calculate_potential_field(
        sim.player, sim.enemies[0], sim.retreat_points, _DT
    )
    ahead = sim.player.position.to_numpy() + heading * 180.0
    sim.obstacles = [_obstacle(float(ahead[0]), float(ahead[2]))]

    gaps = []
    turned = False
    for _ in range(60):
        _advance(sim, sim.enemies[0])
        gaps.append(_edge_gap(sim))
        turned = turned or _state(sim) is not None
    assert turned
    assert min(gaps) > OBSTACLE_MIN_CLEARANCE


def test_reaches_target_beside_the_edge() -> None:
    """縁のそばにいるターゲットへ、格闘の距離まで近づけること."""
    sim = _sim(
        [_obstacle(1000.0, 1000.0)],
        start=(600.0, 1000.0),
        goal=(890.0, 1000.0),
        action="ENGAGE_MELEE",
    )
    closest = math.inf
    for _ in range(100):
        _advance(sim, sim.enemies[0])
        closest = min(closest, abs(890.0 - sim.player.position.x))
    assert closest < 50.0


def test_position_inside_obstacle_is_pushed_to_edge_and_slides() -> None:
    """障害物の内側へ動くと縁へ戻り、縁に沿う速度だけが残ること."""
    sim = _sim([_obstacle(1000.0, 1000.0)], start=(899.0, 1000.0))
    resources = sim.unit_resources[str(sim.player.id)]
    heading = math.radians(45.0)
    diagonal = np.array([math.cos(heading), 0.0, math.sin(heading)])
    resources["velocity_vec"] = diagonal * 80.0
    resources["movement_heading_deg"] = 45.0
    sim._apply_inertia(sim.player, diagonal, _DT)
    assert 0.0 <= _edge_gap(sim) < 0.1
    normal = (sim.player.position.to_numpy() - np.array([1000.0, 0.0, 1000.0])) / 100.0
    assert float(np.dot(resources["velocity_vec"], normal)) == pytest.approx(0, abs=0.1)
    assert resources["velocity_vec"][2] > 0.0


def test_returns_to_previous_position_when_squeezed() -> None:
    """重なった障害物の間へ入り、外へ出せないときは移動前の位置に戻すこと."""
    sim = _sim([_obstacle(1000.0, 910.0), _obstacle(1000.0, 1090.0)])
    before = np.array([940.0, 0.0, 1000.0])
    assert sim._containing_obstacle(before) is None
    pos, normal = sim._keep_out_of_obstacles(before, np.array([1000.0, 0.0, 1000.0]))
    assert normal is not None
    assert sim._containing_obstacle(pos) is None


def test_melee_reposition_stays_out_of_obstacle() -> None:
    """格闘後の再配置でも、障害物の内側に入らないこと."""
    sim = _sim([_obstacle(1000.0, 1000.0)], start=(898.0, 1000.0), goal=(890.0, 1000.0))
    actor, target = sim.player, sim.enemies[0]
    with patch.object(sim, "_process_attack", return_value=True):
        sim._process_engage_melee(
            actor, target, actor.position.to_numpy(), actor.weapons[0], _DT
        )
    assert 890.0 + POST_MELEE_DISTANCE > 900.0
    assert _edge_gap(sim) >= 0.0
    assert actor.position.x != 898.0


def test_passing_clearance_shrinks_to_fit_the_gap() -> None:
    """隙間が狭いと真ん中を通れる距離に縮め、通れない隙間は無視すること."""
    far = [_obstacle(0.0, 0.0), _obstacle(1000.0, 0.0)]
    assert passing_clearances(far) == [OBSTACLE_CLEARANCE] * 2
    narrow = passing_clearances([_obstacle(0.0, 0.0), _obstacle(260.0, 0.0)])
    assert all(OBSTACLE_MIN_CLEARANCE < c < 30.0 for c in narrow)
    closed = [_obstacle(0.0, 0.0), _obstacle(210.0, 0.0)]
    assert passing_clearances(closed) == [OBSTACLE_CLEARANCE] * 2
