"""発砲による露見（抽選・延長・期限切れ・ログ）のテスト."""

import random
from collections.abc import Iterator

import numpy as np
import pytest

from app.engine import firing_exposure
from app.engine.firing_exposure import FiringExposureConfig, exposure_chance
from app.engine.result_summary import compute_detection_summary
from app.engine.rng import seed_numpy_rngs
from app.engine.simulation import BattleSimulator
from app.models.models import BattleLog, MobileSuit, Obstacle, Vector3, Weapon
from app.services.battle_execution import seed_battle_rngs

_ALWAYS = FiringExposureConfig(base_chance=1.0, duration_sec=5.0)
_RIFLE = Weapon(id="rifle", name="Rifle", power=1, range=1100, accuracy=50)
_SABER = Weapon(
    id="saber",
    name="Saber",
    power=1,
    range=1100,
    accuracy=50,
    weapon_type="MELEE",
    is_melee=True,
)


@pytest.fixture(autouse=True)
def _unseed_numpy_rngs() -> Iterator[None]:
    """固定したシードを、後のテストに残さない."""
    yield
    seed_numpy_rngs(None)


def _unit(name: str, team_id: str, x: float, sensor_range: float = 300.0) -> MobileSuit:
    return MobileSuit(
        name=name,
        max_hp=1000,
        current_hp=1000,
        sensor_range=sensor_range,
        position=Vector3(x=x, y=0, z=0),
        weapons=[_RIFLE.model_copy()],
        side="PLAYER" if team_id == "A" else "ENEMY",
        team_id=team_id,
    )


def _duel(
    config: FiringExposureConfig = _ALWAYS, extra: list[MobileSuit] | None = None
) -> tuple[BattleSimulator, MobileSuit, MobileSuit]:
    """索敵範囲 300m の機体を、900m 先から狙う."""
    shooter, target = _unit("Shooter", "A", 0.0), _unit("Target", "B", 900.0)
    sim = BattleSimulator(shooter, [target, *(extra or [])], firing_exposure=config)
    return sim, shooter, target


def _shoot(
    sim: BattleSimulator,
    shooter: MobileSuit,
    target: MobileSuit,
    weapon: Weapon = _RIFLE,
) -> None:
    sim.unit_resources[shooter.id_str]["weapon_states"].clear()
    assert sim._process_attack(
        shooter, target, 900.0, shooter.position.to_numpy(), weapon
    )


def _exposure_logs(sim: BattleSimulator) -> list[BattleLog]:
    return [log for log in sim.logs if log.action_type == "DETECTION" and log.details]


@pytest.mark.parametrize("roll", [0.0, 100.0], ids=["命中", "外れ"])
def test_shot_exposes_shooter_regardless_of_hit(
    monkeypatch: pytest.MonkeyPatch, roll: float
) -> None:
    """命中でも外れでも、索敵範囲の外から撃った機体が見つかる."""
    sim, shooter, target = _duel()
    monkeypatch.setattr(random, "uniform", lambda _a, _b: roll)
    _shoot(sim, shooter, target)

    assert shooter.id in sim.team_detected_units["B"]
    (log,) = _exposure_logs(sim)
    assert (log.actor_id, log.target_id) == (target.id, shooter.id)
    assert log.details == {"source": "FIRING"}
    assert "発砲の閃光" in log.message
    assert "%" not in log.message


def test_exposure_rate_follows_multiplier(monkeypatch: pytest.MonkeyPatch) -> None:
    """倍率を下げると露見する割合が減り、0 では露見しない."""
    seed_battle_rngs(1)
    rates = []
    for multiplier in (1.0, 0.5, 0.0):
        monkeypatch.setattr(
            firing_exposure, "exposure_multiplier", lambda _unit, m=multiplier: m
        )
        sim, shooter, target = _duel(FiringExposureConfig(0.6, 5.0))
        exposed = 0
        for _ in range(1000):
            sim._roll_firing_exposure(shooter, target, _RIFLE)
            exposed += shooter.id in sim.team_detected_units["B"]
            sim.team_detected_units["B"].clear()
            sim.team_exposed_until["B"].clear()
        rates.append(exposed / 1000)
    assert rates == [pytest.approx(0.6, abs=0.05), pytest.approx(0.3, abs=0.05), 0.0]


@pytest.mark.parametrize(("multiplier", "expected"), [(-1.0, 0.0), (9.0, 1.0)])
def test_exposure_chance_is_clamped(
    monkeypatch: pytest.MonkeyPatch, multiplier: float, expected: float
) -> None:
    """確率は 0〜1 に収める."""
    monkeypatch.setattr(
        firing_exposure, "exposure_multiplier", lambda _unit: multiplier
    )
    assert exposure_chance(_ALWAYS, _unit("A", "A", 0.0)) == expected


def test_melee_and_known_shooter_do_not_roll(monkeypatch: pytest.MonkeyPatch) -> None:
    """格闘と、通常の索敵で発見済みの機体では、抽選しない."""
    sim, shooter, target = _duel()

    def _fail() -> float:
        raise AssertionError("抽選した")

    monkeypatch.setattr(sim, "_exposure_rng", type("Rng", (), {"random": _fail})())
    sim._roll_firing_exposure(shooter, target, _SABER)
    assert shooter.id not in sim.team_detected_units["B"]

    sim.team_detected_units["B"].add(shooter.id)
    sim._roll_firing_exposure(shooter, target, _RIFLE)
    assert sim.team_exposed_until["B"] == {}


def test_third_team_is_not_told() -> None:
    """狙われていないチームには知らせない."""
    sim, shooter, target = _duel(extra=[_unit("Third", "C", 950.0)])
    _shoot(sim, shooter, target)
    assert shooter.id not in sim.team_detected_units["C"]


def test_exposure_expires_and_leaves_last_known_position() -> None:
    """時間で切れ、切れた時点の位置を味方全員の最終既知座標に残す."""
    mate = _unit("Mate", "B", 950.0)
    sim, shooter, target = _duel(extra=[mate])
    _shoot(sim, shooter, target)

    sim.elapsed_time = 4.9
    sim._detection_phase()
    assert shooter.id in sim.team_detected_units["B"]

    shooter.position = Vector3(x=10, y=0, z=20)
    sim.elapsed_time = sum([0.1] * 50)
    sim._detection_phase()
    assert shooter.id not in sim.team_detected_units["B"]
    assert sim.team_exposed_until["B"] == {}
    for unit in (target, mate):
        known = sim.unit_resources[unit.id_str]["last_known_enemy_position"]
        assert known == {shooter.id_str: [10, 0, 20]}


def test_hit_while_exposed_extends_without_second_log() -> None:
    """露見中にまた当たると、時間だけが延びる."""
    sim, shooter, target = _duel()
    _shoot(sim, shooter, target)
    sim.elapsed_time = 3.0
    _shoot(sim, shooter, target)

    sim.elapsed_time = 7.9
    sim._detection_phase()
    assert shooter.id in sim.team_detected_units["B"]
    assert len(_exposure_logs(sim)) == 1


def test_normal_detection_replaces_exposure() -> None:
    """露見中に通常の索敵で見つけた敵は、時間で切れない."""
    sim, shooter, target = _duel()
    _shoot(sim, shooter, target)
    target.position = Vector3(x=0, y=0, z=0)
    sim._detection_phase()
    assert sim.team_exposed_until["B"] == {}

    target.position = Vector3(x=900, y=0, z=0)
    sim.elapsed_time = 60.0
    sim._detection_phase()
    assert shooter.id in sim.team_detected_units["B"]


def test_losing_line_of_sight_ends_exposure() -> None:
    """射線を失えば、期限の前でも見失う. 古い期限は残さない."""
    sim, shooter, target = _duel()
    _shoot(sim, shooter, target)
    sim.obstacles = [
        Obstacle(
            obstacle_id="wall", position=Vector3(x=450, y=0, z=0), radius=50, height=100
        )
    ]
    sim._detection_phase()
    assert shooter.id not in sim.team_detected_units["B"]
    assert sim.team_exposed_until["B"] == {}


@pytest.mark.parametrize("has_mate", [True, False])
def test_destroyed_target_leaves_report_to_living_mate(has_mate: bool) -> None:
    """その 1 発で撃破された機体の代わりに、生き残った味方が見つけたことにする."""
    mate = _unit("Mate", "B", 950.0)
    sim, shooter, target = _duel(extra=[mate] if has_mate else [])
    target.current_hp = 0
    sim._roll_firing_exposure(shooter, target, _RIFLE)
    assert [log.actor_id for log in _exposure_logs(sim)] == (
        [mate.id] if has_mate else []
    )


def test_exposure_counts_as_captured_enemy() -> None:
    """戦果サマリーの索敵数に、露見で見つけた敵も数える."""
    sim, shooter, target = _duel()
    _shoot(sim, shooter, target)
    summary = compute_detection_summary(target.id_str, sim.logs, 1)
    assert summary == {"captured": 1, "total": 1}


def test_same_seed_reproduces_exposure_rolls() -> None:
    """シードを固定すると、露見の抽選が同じ並びになる."""

    def _rolls() -> list[bool]:
        seed_battle_rngs(2)
        sim, shooter, target = _duel(FiringExposureConfig(0.5, 5.0))
        rolls = []
        for _ in range(50):
            sim._roll_firing_exposure(shooter, target, _RIFLE)
            rolls.append(shooter.id in sim.team_detected_units["B"])
            sim.team_detected_units["B"].clear()
            sim.team_exposed_until["B"].clear()
        return rolls

    first = _rolls()
    assert set(first) == {True, False}
    assert first == _rolls()


def test_exposure_roll_does_not_consume_shared_rng() -> None:
    """抽選は専用の乱数を使い、命中などの乱数を進めない."""
    sim, shooter, target = _duel()
    before, np_before = random.getstate(), np.random.get_state()[1].tolist()
    sim._roll_firing_exposure(shooter, target, _RIFLE)
    assert random.getstate() == before
    assert np.random.get_state()[1].tolist() == np_before
