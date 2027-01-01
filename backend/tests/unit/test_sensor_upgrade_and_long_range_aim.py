"""索敵の改造と、スキル「長距離照準」のテスト (Issue #856)."""

import numpy as np
import pytest

from app.engine.battle_unit import to_battle_units
from app.engine.battle_utils import boosted_sensor_range
from app.engine.calculator import PilotStats
from app.engine.simulation import BattleSimulator
from app.models.models import BattleField, MobileSuit, SpawnLayout, Vector3, Weapon
from app.services.battle_execution import snapshot_to_mobile_suit

_RIFLE = Weapon(
    id="rifle",
    name="Rifle",
    power=1,
    range=1000,
    accuracy=40,
    optimal_range=500.0,
    decay_rate=0.05,
)
_SABER = _RIFLE.model_copy(
    update={"id": "saber", "weapon_type": "MELEE", "is_melee": True}
)


def _unit(name: str, x: float = 0.0, bonus: float = 0.0) -> MobileSuit:
    return MobileSuit(
        name=name,
        max_hp=1000,
        current_hp=1000,
        sensor_range=500.0,
        sensor_range_bonus=bonus,
        position=Vector3(x=x, y=0, z=0),
        weapons=[_RIFLE.model_copy()],
        side="PLAYER" if name == "A" else "ENEMY",
        team_id=name,
    )


def _hit_chance(
    level: int, distance: float, sht: int = 0, weapon: Weapon = _RIFLE
) -> float:
    shooter, target = _unit("A"), _unit("B", distance)
    sim = BattleSimulator(
        shooter,
        [target],
        player_skills={"long_range_aim": level},
        player_pilot_stats=PilotStats(sht=sht, mel=sht),
    )
    # 攻撃の向きによる倍率を 1.0 にする
    sim.unit_resources[str(target.id)]["body_heading_deg"] = 90.0
    return sim._estimate_hit_chance(shooter, target, weapon, distance)[0]


def test_default_bonus_keeps_sensor_range() -> None:
    """改造していない機体と、列が無い頃のスナップショットは、素の索敵範囲のまま."""
    assert boosted_sensor_range(_unit("A")) == 500.0
    snapshot = _unit("A").model_dump(mode="json")
    del snapshot["sensor_range_bonus"]
    assert boosted_sensor_range(snapshot_to_mobile_suit(snapshot)) == 500.0


@pytest.mark.parametrize(("bonus", "found"), [(0.0, False), (15.0, True)])
def test_upgraded_unit_detects_farther(
    monkeypatch: pytest.MonkeyPatch, bonus: float, found: bool
) -> None:
    """素の索敵範囲の外の敵を、改造した機体だけが見つける."""
    monkeypatch.setattr("app.engine.targeting.random.random", lambda: 0.0)
    player, enemies = to_battle_units(_unit("A", bonus=bonus), [_unit("B", 540.0)])
    sim = BattleSimulator(player, enemies)
    sim._detection_phase()

    assert (enemies[0].id in sim.team_detected_units["A"]) is found
    assert player.id not in sim.team_detected_units["B"]


@pytest.mark.parametrize("layout", list(SpawnLayout))
@pytest.mark.parametrize("upgraded", ["all", "half"])
def test_no_detection_at_start_with_upgraded_units(
    layout: SpawnLayout, upgraded: str
) -> None:
    """索敵を上限まで改造した機体がいても、開始時に索敵が成立しない."""
    units = [
        _unit(f"u{i}", bonus=15.0 if upgraded == "all" or i % 2 else 0.0)
        for i in range(50)
    ]
    for unit in units:
        unit.sensor_range = 800.0
    sim = BattleSimulator(
        units[0], units[1:], battlefield=BattleField(spawn_layout=layout)
    )
    points = np.array([[u.position.x, u.position.z] for u in units])
    distances = np.linalg.norm(points[:, None] - points[None], axis=2)
    np.fill_diagonal(distances, np.inf)

    assert (distances.min(axis=1) > sim._effective_sensor_ranges()).all()


def test_team_battle_field_grows_with_upgrade() -> None:
    """配置形式の指定が無い戦闘のフィールドも、改造後の索敵範囲で決まる."""
    sizes = []
    for bonus in (0.0, 15.0):
        units = [_unit("A", bonus=bonus), _unit("B")]
        for unit in units:
            unit.sensor_range = 2000.0
        sim = BattleSimulator(units[0], units[1:], battlefield=BattleField())
        sizes.append(sim.map_bounds[1] - sim.map_bounds[0])
    assert sizes[1] > sizes[0]


def test_skill_reduces_only_far_side_penalty() -> None:
    """遠い側の命中低下だけが、1Lv あたり 10% 軽くなる."""
    # 最適距離より 300m 遠い。低下は 300 × 0.05 = 15%
    assert _hit_chance(1, 800.0) - _hit_chance(0, 800.0) == pytest.approx(1.5)
    assert _hit_chance(5, 800.0) - _hit_chance(0, 800.0) == pytest.approx(7.5)
    for distance in (250.0, 500.0):
        assert _hit_chance(5, distance) == _hit_chance(0, distance)


def test_skill_does_not_affect_melee_weapon() -> None:
    """格闘武器には効かない."""
    assert _hit_chance(5, 800.0, weapon=_SABER) == _hit_chance(0, 800.0, weapon=_SABER)


def test_skill_and_sht_keep_part_of_penalty() -> None:
    """SHT の軽減 50% と重ねても、命中低下の 30% は残る."""
    gain = _hit_chance(5, 800.0, sht=60) - _hit_chance(0, 800.0, sht=60)
    assert gain == pytest.approx(15.0 * 0.2)
