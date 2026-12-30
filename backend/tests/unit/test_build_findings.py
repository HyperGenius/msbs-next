"""Tests for app.engine.build_findings."""

from typing import Any

import pytest

from app.engine.build_diagnosis import BlockedReason
from app.engine.build_findings import select_build_findings
from app.models.models import BuildFinding, FindingDirection, FindingKind

_IMPROVEMENT = FindingDirection.IMPROVEMENT
_STRENGTH = FindingDirection.STRENGTH


def _weapon(**overrides: Any) -> dict[str, Any]:
    return {
        "weapon_id": "rifle",
        "weapon_name": "Beam Rifle",
        "damage_type": "BEAM",
        "optimal_range": 400.0,
        "attempts": 20,
        "hits": 4,
        "avg_hit_chance": 17.0,
        "avg_optimal_hit_chance": 20.0,
        "avg_distance_gap": 90.0,
        "avg_abs_distance_gap": 90.0,
        **overrides,
    }


def _stats(**overrides: Any) -> dict[str, Any]:
    """どの種別の所見も出ない集計."""
    return {
        "weapons": [_weapon()],
        "blocked_attacks": _blocked(),
        "damage_taken": _taken(),
        "max_hp": 1000,
        "resistances": {"BEAM": 0.0, "PHYSICAL": 0.0},
        "environment": _environment(),
        **overrides,
    }


def _blocked(**counts: int) -> dict[str, dict[str, int]]:
    return {
        reason.value: {
            "count": counts.get(reason.value, 0),
            "steps": counts.get(reason.value, 0) * 5,
        }
        for reason in BlockedReason
    }


def _taken(beam: int = 0, physical: int = 0, melee: int = 0, hits: int = 5) -> dict:
    return {
        kind: {"hits": hits if damage else 0, "damage": damage}
        for kind, damage in (("BEAM", beam), ("PHYSICAL", physical), ("MELEE", melee))
    }


def _environment(**overrides: Any) -> dict[str, Any]:
    return {
        "terrain_grade": "A",
        "ranged_attempts": 20,
        "avg_minovsky_multiplier": 1.0,
        "avg_environment_multiplier": 1.0,
        **overrides,
    }


_FAR = _weapon(avg_hit_chance=10.0, avg_distance_gap=120.0, avg_abs_distance_gap=130.0)
_NEAR_OPTIMAL = _weapon(
    avg_hit_chance=20.0, avg_distance_gap=10.0, avg_abs_distance_gap=20.0
)


def _select(**overrides: Any) -> list[BuildFinding]:
    findings = select_build_findings(_stats(**overrides))
    assert findings is not None
    return findings


def _labels(findings: list[BuildFinding]) -> list[tuple[FindingKind, FindingDirection]]:
    return [(f.kind, f.direction) for f in findings]


def test_no_findings() -> None:
    """伝えることが無ければ空、集計が無い結果では None になる."""
    assert _select() == []
    assert select_build_findings(None) is None


def test_no_attacks_gives_no_findings() -> None:
    """1回も攻撃せず、平均が null の集計でも落ちない."""
    unused = _weapon(
        attempts=0,
        avg_hit_chance=None,
        avg_optimal_hit_chance=None,
        avg_distance_gap=None,
        avg_abs_distance_gap=None,
    )
    environment = _environment(
        terrain_grade="C",
        ranged_attempts=0,
        avg_minovsky_multiplier=None,
        avg_environment_multiplier=None,
    )
    assert _select(weapons=[unused], environment=environment) == []


def test_stats_saved_before_new_keys_still_work() -> None:
    """最適距離での命中率と最大 HP が無い集計では、その値を使う所見だけを出さない."""
    stats = _stats(
        weapons=[_FAR],
        damage_taken=_taken(beam=900),
        environment=_environment(terrain_grade="D"),
    )
    del stats["max_hp"]
    stats["weapons"] = [
        {k: v for k, v in _FAR.items() if k != "avg_optimal_hit_chance"}
    ]
    findings = select_build_findings(stats)
    assert findings is not None
    assert _labels(findings) == [(FindingKind.BATTLEFIELD, _IMPROVEMENT)]


def test_range_improvement_has_evidence_and_suggestions() -> None:
    """最適距離より命中率が大きく下がった武器を、根拠と変更先つきで返す."""
    (finding,) = _select(weapons=[_weapon(weapon_id="other"), _FAR])

    assert (finding.kind, finding.direction) == (
        FindingKind.ENGAGEMENT_RANGE,
        _IMPROVEMENT,
    )
    assert finding.evidence["weapon_id"] == "rifle"
    assert finding.evidence["avg_distance_gap"] == 120.0
    assert finding.suggestions == ["TACTICS_RANGE", "WEAPON"]


@pytest.mark.parametrize(
    "weapon",
    [
        {**_FAR, "attempts": 9},
        {**_FAR, "damage_type": "MELEE"},
        # 遠い攻撃と近い攻撃が打ち消し合い、どちらへ直せばよいか分からない。
        {**_FAR, "avg_distance_gap": 10.0},
        # 命中率は低いが、最適距離でも低い。
        _weapon(avg_hit_chance=5.0, avg_optimal_hit_chance=5.5),
    ],
    ids=["few", "melee", "mixed", "low-everywhere"],
)
def test_range_is_skipped(weapon: dict[str, Any]) -> None:
    """件数不足・格闘・向きが定まらない間合い・元から低い命中率では出さない."""
    assert _select(weapons=[weapon]) == []


def test_range_strength_uses_main_weapon() -> None:
    """持ち味は、いちばん使った武器の間合いで決める."""
    main = {**_NEAR_OPTIMAL, "weapon_id": "main", "attempts": 30}

    (finding,) = _select(weapons=[_weapon(), main])
    assert _labels([finding]) == [(FindingKind.ENGAGEMENT_RANGE, _STRENGTH)]
    assert finding.evidence["weapon_id"] == "main"
    assert finding.suggestions == []

    assert _select(weapons=[_weapon(attempts=40), main]) == []


def test_blocked_attack_picks_most_frequent_reason() -> None:
    """撃てなかった理由のうち、いちばん多いものを返す."""
    (finding,) = _select(blocked_attacks=_blocked(EN_SHORTAGE=9, WEAPON_SWITCH=4))

    assert finding.kind == FindingKind.BLOCKED_ATTACK
    assert finding.evidence == {
        "reason": "EN_SHORTAGE",
        "count": 9,
        "steps": 45,
        "attempts": 20,
    }
    assert finding.suggestions == ["WEAPON", "MOBILE_SUIT"]


@pytest.mark.parametrize(
    ("weapons", "counts"),
    [
        ([_weapon()], {"COOLDOWN": 30, "LOS_BLOCKED": 30}),
        ([_weapon(attempts=9)], {"EN_SHORTAGE": 1}),
        ([_weapon(attempts=3)], {"EN_SHORTAGE": 3}),
        ([_weapon(attempts=100)], {"EN_SHORTAGE": 5}),
    ],
    ids=["unchangeable", "once", "few-chances", "small-ratio"],
)
def test_blocked_attack_is_skipped(
    weapons: list[dict[str, Any]], counts: dict[str, int]
) -> None:
    """変えられない理由・件数不足・割合が小さいときは出さない."""
    assert _select(weapons=weapons, blocked_attacks=_blocked(**counts)) == []


def test_damage_type_improvement() -> None:
    """片方の属性に偏った大きな被ダメージを、耐性の高い機体への変更つきで返す."""
    (finding,) = _select(damage_taken=_taken(beam=800, physical=100))

    assert _labels([finding]) == [(FindingKind.DAMAGE_TYPE, _IMPROVEMENT)]
    assert finding.evidence["damage_type"] == "BEAM"
    assert finding.evidence["total_damage"] == 900
    assert finding.suggestions == ["MOBILE_SUIT"]


@pytest.mark.parametrize(
    "overrides",
    [
        {"damage_taken": _taken(beam=800, hits=2)},
        {"damage_taken": _taken(beam=499)},
        {"damage_taken": _taken(beam=600, physical=500)},
        {"damage_taken": _taken(melee=1000)},
        {
            "damage_taken": _taken(beam=500),
            "resistances": {"BEAM": 0.2, "PHYSICAL": 0.0},
        },
    ],
    ids=["few", "small", "not-biased", "melee", "already-resistant"],
)
def test_damage_type_is_skipped(overrides: dict[str, Any]) -> None:
    """件数不足・小さい・偏りが無い・格闘・耐性が十分なときは出さない."""
    assert _select(**overrides) == []


def test_damage_type_strength_counts_prevented_damage() -> None:
    """耐性で防いだダメージが大きければ、持ち味にする."""
    (finding,) = _select(
        damage_taken=_taken(beam=700), resistances={"BEAM": 0.3, "PHYSICAL": 0.0}
    )

    assert _labels([finding]) == [(FindingKind.DAMAGE_TYPE, _STRENGTH)]
    assert finding.evidence["prevented_damage"] == 300


@pytest.mark.parametrize(
    ("environment", "suggestions"),
    [
        ({"terrain_grade": "C"}, ["MOBILE_SUIT"]),
        ({"avg_minovsky_multiplier": 0.7}, ["MELEE_BUILD"]),
        (
            {"terrain_grade": "D", "avg_environment_multiplier": 0.7},
            ["MOBILE_SUIT", "MELEE_BUILD"],
        ),
    ],
)
def test_battlefield_suggestions_follow_the_cause(
    environment: dict[str, Any], suggestions: list[str]
) -> None:
    """地形適性なら機体、射撃の命中率の低下なら格闘寄りのビルドを勧める."""
    (finding,) = _select(environment=_environment(**environment))

    assert _labels([finding]) == [(FindingKind.BATTLEFIELD, _IMPROVEMENT)]
    assert finding.suggestions == suggestions


def test_battlefield_strength_and_small_effect() -> None:
    """適性 S は持ち味にし、B と小さい命中率の低下は出さない."""
    (finding,) = _select(environment=_environment(terrain_grade="S"))
    assert _labels([finding]) == [(FindingKind.BATTLEFIELD, _STRENGTH)]

    small = _environment(terrain_grade="B", avg_minovsky_multiplier=0.9)
    assert _select(environment=small) == []


def test_findings_are_ordered_by_impact_and_limited() -> None:
    """4種別とも伸びしろなら、影響の大きい順に3件だけ返す."""
    findings = _select(
        weapons=[_FAR],  # 2.0 倍
        blocked_attacks=_blocked(EN_SHORTAGE=20),  # 5.0 倍
        damage_taken=_taken(beam=600),  # 1.2 倍
        environment=_environment(avg_minovsky_multiplier=0.5),  # 2.5 倍
    )
    assert [f.kind for f in findings] == [
        FindingKind.BLOCKED_ATTACK,
        FindingKind.BATTLEFIELD,
        FindingKind.ENGAGEMENT_RANGE,
    ]


def test_ties_keep_kind_order() -> None:
    """影響が同じなら、種別の順に並べる."""
    findings = _select(
        weapons=[_FAR],  # 2.0 倍
        damage_taken=_taken(beam=1000),  # 2.0 倍
        environment=_environment(terrain_grade="D"),  # 2.0 倍
    )
    assert [f.kind for f in findings] == [
        FindingKind.ENGAGEMENT_RANGE,
        FindingKind.DAMAGE_TYPE,
        FindingKind.BATTLEFIELD,
    ]


def test_one_strength_is_kept_after_improvements() -> None:
    """伸びしろが3件あっても、持ち味を1件だけ最後に残す."""
    findings = _select(
        weapons=[_FAR],
        blocked_attacks=_blocked(EN_SHORTAGE=20),
        damage_taken=_taken(beam=600),
        environment=_environment(terrain_grade="S"),
    )
    assert _labels(findings) == [
        (FindingKind.BLOCKED_ATTACK, _IMPROVEMENT),
        (FindingKind.ENGAGEMENT_RANGE, _IMPROVEMENT),
        (FindingKind.BATTLEFIELD, _STRENGTH),
    ]


def test_only_one_strength_is_returned() -> None:
    """持ち味が2つあれば、影響の大きい方だけを返す."""
    findings = _select(
        weapons=[_NEAR_OPTIMAL], environment=_environment(terrain_grade="S")
    )
    assert _labels(findings) == [(FindingKind.ENGAGEMENT_RANGE, _STRENGTH)]
