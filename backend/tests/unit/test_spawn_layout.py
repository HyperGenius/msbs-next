"""バトルロイヤルの配置形式・段階的な収縮・巡回のテスト."""

import logging
import random

import numpy as np
import pytest

from app.engine.constants import (
    CLUSTER_DETECTION_MARGIN,
    MIN_SHRUNK_FIELD_SIZE,
    SPAWN_LAYOUT_SHRINK_STAGES,
)
from app.engine.rng import seed_numpy_rngs
from app.engine.simulation import BattleSimulator
from app.models.models import (
    BattleField,
    MobileSuit,
    SpawnLayout,
    SpawnZone,
    Vector3,
    Weapon,
)


def _unit(name: str, sensor_range: float = 500.0) -> MobileSuit:
    return MobileSuit(
        name=name,
        max_hp=100_000,
        current_hp=100_000,
        armor=0,
        mobility=1.0,
        position=Vector3(x=0, y=0, z=0),
        sensor_range=sensor_range,
        side="PLAYER",
        weapons=[
            Weapon(id=f"w_{name}", name="Gun", power=1, range=400.0, accuracy=50.0)
        ],
    )


@pytest.fixture(autouse=True)
def _restore_rng():
    """固定したシードを、ほかのテストへ持ち越さない."""
    yield
    random.seed()
    seed_numpy_rngs(None)


def _sim(
    layout: SpawnLayout | None,
    count: int = 50,
    sensor_ranges: list[float] | None = None,
    **battlefield: object,
) -> BattleSimulator:
    random.seed(1)
    seed_numpy_rngs(1)
    ranges = sensor_ranges or [500.0] * count
    units = [_unit(f"u{i}", r) for i, r in enumerate(ranges)]
    return BattleSimulator(
        units[0],
        units[1:],
        battlefield=BattleField(spawn_layout=layout, **battlefield),
    )


def _distances(sim: BattleSimulator) -> np.ndarray:
    positions = np.array([[u.position.x, u.position.z] for u in sim.units])
    distances = np.linalg.norm(positions[:, None] - positions[None], axis=2)
    np.fill_diagonal(distances, np.inf)
    return distances


@pytest.mark.parametrize("layout", list(SpawnLayout))
@pytest.mark.parametrize("density", ["NONE", "MEDIUM", "DENSE"])
@pytest.mark.parametrize("count", [2, 3, 7, 23, 50])
def test_no_enemy_in_sensor_range_at_start(
    layout: SpawnLayout, density: str, count: int
) -> None:
    """開始時に、どの機体の索敵範囲にも敵がいないこと."""
    ranges = [500.0 + 40.0 * (i % 6) for i in range(count)]
    ranges[-1] = 900.0
    sim = _sim(layout, sensor_ranges=ranges, obstacle_density=density)

    assert (_distances(sim).min(axis=1) > np.array(ranges)).all()


def test_spacing_uses_sensor_range_after_minovsky_effect() -> None:
    """集団の間隔は、ミノフスキー粒子で縮んだ後の索敵範囲で決めること."""
    normal = _sim(SpawnLayout.CLUSTERED, count=3, obstacle_density="NONE")
    random.seed(1)
    seed_numpy_rngs(1)
    units = [_unit(f"u{i}") for i in range(3)]
    dense = BattleSimulator(
        units[0],
        units[1:],
        battlefield=BattleField(
            spawn_layout=SpawnLayout.CLUSTERED, obstacle_density="NONE"
        ),
        minovsky_density=1.0,
    )

    assert _distances(dense).min() > 250.0
    assert _distances(dense).min() < _distances(normal).min() - 100.0


@pytest.mark.parametrize("layout", list(SpawnLayout))
def test_units_spawn_inside_field_and_outside_obstacles(layout: SpawnLayout) -> None:
    """フィールドの中の、障害物に重ならない位置に出ること."""
    sim = _sim(layout, obstacle_density="DENSE")
    low, high = sim.map_bounds
    for unit in sim.units:
        assert low < unit.position.x < high
        assert low < unit.position.z < high
        for obstacle in sim.obstacles:
            gap = np.hypot(
                unit.position.x - obstacle.position.x,
                unit.position.z - obstacle.position.z,
            )
            assert gap > obstacle.radius


def test_clustered_units_have_neighbours_and_scattered_units_do_not() -> None:
    """小集団では索敵範囲の少し外に 2 機以上いて、散らす配置ではいないこと."""
    # 2 機分のスポーン領域のずれを見込む。
    near = 500.0 + CLUSTER_DETECTION_MARGIN + 100.0
    clustered = (_distances(_sim(SpawnLayout.CLUSTERED)) <= near).sum(axis=1)
    scattered = (_distances(_sim(SpawnLayout.SCATTERED)) <= near).sum(axis=1)

    assert (clustered >= 2).all()
    assert scattered.mean() < 1.0


def test_clustered_units_head_for_group_center() -> None:
    """小集団の機体は、集団の中心へ向かって動き始めること."""
    sim = _sim(SpawnLayout.CLUSTERED, obstacle_density="NONE")
    for unit in sim.units:
        resources = sim.unit_resources[str(unit.id)]
        to_center = resources["patrol_point"] - unit.position.to_numpy()
        assert float(np.dot(resources["velocity_vec"], to_center)) > 0.0


def test_placement_is_reproducible() -> None:
    """同じシードなら同じ配置になること."""
    first = [u.position for u in _sim(SpawnLayout.CLUSTERED).units]
    assert first == [u.position for u in _sim(SpawnLayout.CLUSTERED).units]


def test_warns_when_field_is_too_small(caplog: pytest.LogCaptureFixture) -> None:
    """間隔を取れない広さなら、置いたうえで警告を出すこと."""
    with caplog.at_level(logging.WARNING):
        sim = _sim(SpawnLayout.SCATTERED, field_size=2000.0)
    assert len(sim.battlefield.spawn_zones) == 50
    assert "配置形式" in caplog.text


def test_layout_is_ignored_for_team_battle_and_explicit_zones() -> None:
    """チーム戦とスポーン領域の指定があるときは、配置形式を使わないこと."""
    ally, leader, enemy = _unit("ally"), _unit("leader"), _unit("enemy")
    ally.team_id = leader.team_id = "A"
    team = BattleSimulator(
        leader,
        [ally, enemy],
        battlefield=BattleField(spawn_layout=SpawnLayout.CLUSTERED),
    )
    assert len(team.battlefield.spawn_zones) == 2

    a, b = _unit("a"), _unit("b")
    a.team_id, b.team_id = "A", "B"
    zones = [
        SpawnZone(team_id="A", center=Vector3(x=300, y=0, z=300), radius=0.0),
        SpawnZone(team_id="B", center=Vector3(x=1700, y=0, z=1700), radius=0.0),
    ]
    explicit = BattleSimulator(
        a,
        [b],
        battlefield=BattleField(
            spawn_layout=SpawnLayout.CLUSTERED, spawn_zones=zones, field_size=2000.0
        ),
    )
    assert (a.position.x, b.position.x) == (300, 1700)
    assert explicit.map_bounds == (0.0, 2000.0)


@pytest.mark.parametrize("layout", list(SpawnLayout))
def test_area_shrinks_at_configured_steps(layout: SpawnLayout) -> None:
    """決めた時刻に、開始時の辺長に対する比率まで縮むこと."""
    sim = _sim(layout)
    initial = sim.map_bounds[1] - sim.map_bounds[0]
    center = sum(sim.map_bounds) / 2.0
    expected = initial
    stages = dict(SPAWN_LAYOUT_SHRINK_STAGES[layout])
    for step in range(max(stages) + 50):
        sim._step_count = step
        sim._area_shrink_phase()
        if step in stages:
            expected = max(MIN_SHRUNK_FIELD_SIZE, initial * stages[step])
        assert sim.map_bounds[1] - sim.map_bounds[0] == pytest.approx(expected)
        assert sum(sim.map_bounds) / 2.0 == pytest.approx(center)
    assert expected < initial
    logs = [log for log in sim.logs if log.action_type == "AREA_SHRINK"]
    assert len(logs) == len(stages)


def test_area_does_not_shrink_when_disabled() -> None:
    """area_shrink が false なら縮まないこと."""
    sim = _sim(SpawnLayout.SCATTERED, area_shrink=False)
    before = sim.map_bounds
    for step, _ in SPAWN_LAYOUT_SHRINK_STAGES[SpawnLayout.SCATTERED]:
        sim._step_count = step
        sim._area_shrink_phase()
    assert sim.map_bounds == before


# --- 敵を発見していないときの行き先 ---


def _duel() -> tuple[BattleSimulator, MobileSuit, MobileSuit, dict]:
    player, enemy = _unit("player"), _unit("enemy")
    player.position = Vector3(x=1000, y=0, z=1000)
    enemy.position = Vector3(x=1700, y=0, z=1000)
    sim = BattleSimulator(player, [enemy])
    resources = sim.unit_resources[str(player.id)]
    resources["current_action"] = "MOVE"
    return sim, player, enemy, resources


def test_undetected_enemy_position_does_not_affect_movement() -> None:
    """発見していない敵がどこにいても、進む向きが変わらないこと."""
    sim, player, enemy, resources = _duel()
    enemy.weapons[0].power = 1_000_000
    resources["patrol_point"] = np.array([1000.0, 0.0, 400.0])
    directions = []
    for x, z in ((1700, 1000), (300, 1000), (1000, 1600)):
        enemy.position = Vector3(x=x, y=0, z=z)
        sim._movement_grid = sim._threat_repulsion_grid = None
        directions.append(sim._calculate_potential_field(player))
    np.testing.assert_allclose(directions, [[0.0, 0.0, -1.0]] * 3, atol=1e-6)


def test_mission_units_head_for_undetected_enemy() -> None:
    """homes_on_undetected なら、発見していない敵へ向かうこと."""
    sim, player, _, resources = _duel()
    sim._homes_on_undetected = True
    resources["patrol_point"] = np.array([1000.0, 0.0, 400.0])
    direction = sim._calculate_potential_field(player)
    np.testing.assert_allclose(direction, [1.0, 0.0, 0.0], atol=1e-6)


def test_heads_for_last_known_position_then_forgets_it() -> None:
    """最終既知座標へ向かい、着いても見つからなければ巡回に戻ること."""
    sim, player, enemy, resources = _duel()
    resources["last_known_enemy_position"][str(enemy.id)] = [1500.0, 0.0, 1000.0]

    destination, is_last_known = sim._search_destination(
        player, player.position.to_numpy()
    )
    assert is_last_known
    np.testing.assert_allclose(destination, [1500.0, 0.0, 1000.0])

    _, is_last_known = sim._search_destination(player, np.array([1450.0, 0.0, 1000.0]))
    assert not is_last_known
    assert resources["last_known_enemy_position"] == {}


@pytest.mark.parametrize("reason", ["detected", "destroyed", "outside"])
def test_forgets_stale_last_known_position(reason: str) -> None:
    """再発見・撃破・エリア外になった敵の最終既知座標を忘れること."""
    sim, player, enemy, resources = _duel()
    resources["last_known_enemy_position"][str(enemy.id)] = [1900.0, 0.0, 1000.0]
    if reason == "detected":
        sim.team_detected_units[player.team_id].add(enemy.id)
    elif reason == "destroyed":
        enemy.current_hp = 0
    else:
        sim.map_bounds = (500.0, 1500.0)

    assert not sim._search_destination(player, player.position.to_numpy())[1]
    assert resources["last_known_enemy_position"] == {}


def test_patrol_point_changes_on_arrival_or_when_outside_area() -> None:
    """巡回地点は、着くか、収縮でエリアの外になるまで変わらないこと."""
    sim, player, _, resources = _duel()
    position = player.position.to_numpy()
    resources["patrol_point"] = np.array([1900.0, 0.0, 1900.0])
    assert sim._patrol_point(player, position)[0] == 1900.0

    sim.map_bounds = (200.0, 1800.0)
    inside = sim._patrol_point(player, position)
    assert 200.0 <= inside[0] <= 1800.0
    assert 200.0 <= inside[2] <= 1800.0

    resources["patrol_point"] = position.copy()
    assert not np.array_equal(sim._patrol_point(player, position), position)
