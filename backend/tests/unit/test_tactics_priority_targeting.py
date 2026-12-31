"""戦術の priority が、戦闘のターゲット選択に効くことのテスト."""

import pytest

from app.engine.simulation import BattleSimulator
from app.models.models import MobileSuit, Vector3, Weapon


def _unit(
    name: str,
    team_id: str,
    x: float,
    *,
    priority: str = "CLOSEST",
    max_hp: int = 1000,
    current_hp: int | None = None,
    power: int = 100,
) -> MobileSuit:
    return MobileSuit(
        name=name,
        max_hp=max_hp,
        current_hp=max_hp if current_hp is None else current_hp,
        armor=0,
        mobility=1.0,
        position=Vector3(x=x, y=0, z=1000),
        weapons=[
            Weapon(id=f"w-{name}", name="Rifle", power=power, range=600, accuracy=80)
        ],
        side="PLAYER" if team_id == "PT" else "ENEMY",
        team_id=team_id,
        tactics={"priority": priority, "range": "BALANCED"},
    )


def _setup(priority: str, *enemies: MobileSuit) -> tuple[BattleSimulator, MobileSuit]:
    actor = _unit("Actor", "PT", 0.0, priority=priority)
    sim = BattleSimulator(actor, list(enemies))
    # 配置はシミュレーターが決め直すので、テストの位置に戻す。
    actor.position = Vector3(x=0, y=0, z=1000)
    for enemy, x in zip(enemies, _ENEMY_X, strict=False):
        enemy.position = Vector3(x=x, y=0, z=1000)
    sim.team_detected_units["PT"] = {e.id for e in enemies}
    return sim, actor


_ENEMY_X = (200.0, 350.0, 450.0, 550.0, 1500.0)


def _enemies() -> list[MobileSuit]:
    """Near / Weak / Strong / Threat は射程内、FarWeak は射程外に置く."""
    return [
        _unit("Near", "ET", 200.0),
        _unit("Weak", "ET", 350.0, current_hp=500),
        _unit("Strong", "ET", 450.0, max_hp=3000),
        _unit("Threat", "ET", 550.0, power=900),
        _unit("FarWeak", "ET", 1500.0, current_hp=100),
    ]


@pytest.mark.parametrize(
    ("priority", "expected"),
    [
        ("CLOSEST", "Near"),
        ("WEAKEST", "Weak"),
        ("STRONGEST", "Strong"),
        ("THREAT", "Threat"),
    ],
)
def test_priority_decides_target(priority: str, expected: str) -> None:
    """同じ戦場でも priority を変えると狙う敵が変わり、理由がログに残る."""
    sim, actor = _setup(priority, *_enemies())

    target = sim._select_target_fuzzy(actor)

    assert target is not None
    assert target.name == expected
    log = [entry for entry in sim.logs if entry.action_type == "TARGET_SELECTION"][-1]
    assert "[戦術: " in log.message
    assert log.fuzzy_scores is not None


def test_weakest_picks_out_of_range_enemy_when_none_in_range() -> None:
    """射程内に敵がいなければ、射程外の敵から選ぶ."""
    near, far = _unit("Near", "ET", 0), _unit("Far", "ET", 0, current_hp=100)
    sim, actor = _setup("WEAKEST", near, far)
    near.position = Vector3(x=700, y=0, z=1000)
    far.position = Vector3(x=750, y=0, z=1000)

    assert sim._select_target_fuzzy(actor) is far


def test_tied_enemies_are_all_preferred() -> None:
    """同じ値の敵が並んだら全員を優先し、その中の選択はファジィ推論に任せる."""
    a, b = _unit("A", "ET", 0), _unit("B", "ET", 0)
    sim, actor = _setup("WEAKEST", a, b)

    assert sim._priority_target_ids(actor, [a, b]) == {str(a.id), str(b.id)}


def test_random_keeps_target_until_it_is_lost() -> None:
    """RANDOM は毎ステップ選び直さず、相手が倒れたら別の敵を選ぶ."""
    enemies = _enemies()[:3]
    sim, actor = _setup("RANDOM", *enemies)

    first = sim._priority_target_ids(actor, enemies)
    assert all(sim._priority_target_ids(actor, enemies) == first for _ in range(20))

    rest = [e for e in enemies if str(e.id) not in first]
    assert sim._priority_target_ids(actor, rest) <= {str(e.id) for e in rest}


def test_random_choice_varies() -> None:
    """RANDOM の選択は戦闘ごとに変わる."""
    enemies = _enemies()[:3]
    sim, actor = _setup("RANDOM", *enemies)
    chosen = set()
    for _ in range(60):
        sim.unit_resources[str(actor.id)].pop("random_target_id", None)
        chosen |= sim._priority_target_ids(actor, enemies)

    assert len(chosen) > 1
