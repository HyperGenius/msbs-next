# backend/app/engine/build_findings.py
"""出撃ビルドの集計から、プレイヤーに伝える所見を選ぶ.

文言は持たない。オペレーターを変えたときに、過去のバトルの文言も変えられるようにするため。
結果は保存せず、読むたびに作る。しきい値を直すと、過去のバトルの所見も変わる。
しきい値は `scripts/simulation/local_sim/findings_bench.py` の計測で決めた。
"""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from app.engine.build_diagnosis import BlockedReason, DamageType
from app.engine.constants import TERRAIN_ADAPTABILITY_MODIFIERS
from app.models.models import (
    BuildFinding,
    FindingDirection,
    FindingKind,
    FindingSuggestion,
)

MAX_FINDINGS = 3
# 攻撃の平均を判断に使うのに必要な攻撃回数。
MIN_ATTEMPTS = 10

# 最適距離で撃った場合に比べて、命中率が下がった割合。
RANGE_HIT_LOSS_RATIO = 0.25
RANGE_MIN_GAP_M = 50.0
RANGE_GOOD_HIT_LOSS_RATIO = 0.1
RANGE_GOOD_ABS_GAP_M = 70.0

# 攻撃の機会（攻撃回数 + 撃てなかった回数）のうち、撃てなかった割合。
BLOCKED_RATIO = 0.10
MIN_BLOCKED_COUNT = 2

MIN_DAMAGE_HITS = 3
# 1つの属性から受けたダメージの、最大 HP に対する割合。
DAMAGE_HP_RATIO = 0.5
# 1つの属性から受けたダメージの、全ダメージに対する割合。
DAMAGE_SHARE = 0.75
# 耐性がこの値以上なら、機体を替えても被ダメージはあまり減らない。
DAMAGE_ENOUGH_RESISTANCE = 0.2
# 耐性で防いだダメージの、最大 HP に対する割合。
PREVENTED_HP_RATIO = 0.15

# ミノフスキーと環境で、射撃の命中率が下がった割合。
RANGED_PENALTY_RATIO = 0.2
# 地形適性で移動速度が下がった割合。
TERRAIN_SPEED_LOSS_RATIO = 0.3

# 冷却待ちはほぼ全ての機体で起きる。射線切れはビルドで変えられない。どちらも含めない。
_BLOCKED_SUGGESTIONS: dict[BlockedReason, list[FindingSuggestion]] = {
    BlockedReason.EN_SHORTAGE: [
        FindingSuggestion.WEAPON,
        FindingSuggestion.MOBILE_SUIT,
    ],
    BlockedReason.OUT_OF_AMMO: [FindingSuggestion.WEAPON],
    BlockedReason.WEAPON_SWITCH: [
        FindingSuggestion.TACTICS_WEAPON_SWITCH,
        FindingSuggestion.WEAPON,
    ],
}

Stats = Mapping[str, Any]


@dataclass(frozen=True)
class _Candidate:
    """所見の候補. `impact` は値がしきい値の何倍かで、種別をまたいで比べる."""

    impact: float
    finding: BuildFinding


def _candidate(
    impact: float,
    kind: FindingKind,
    evidence: dict[str, Any],
    suggestions: list[FindingSuggestion] | None = None,
) -> _Candidate:
    """候補を作る. 勧める変更先があれば伸びしろ、無ければ持ち味とする."""
    return _Candidate(
        impact,
        BuildFinding(
            kind=kind,
            direction=(
                FindingDirection.IMPROVEMENT
                if suggestions
                else FindingDirection.STRENGTH
            ),
            evidence=evidence,
            suggestions=suggestions or [],
        ),
    )


def _strongest(candidates: list[_Candidate]) -> _Candidate | None:
    return max(candidates, key=lambda c: c.impact, default=None)


def _range_candidate(stats: Stats) -> _Candidate | None:
    """射撃武器の間合いを見る.

    格闘武器は、最適距離が既定値のままのことがあるため使わない。
    """
    # 最適距離での命中率を保存する前の結果には、この値が無い。
    weapons = [
        w
        for w in stats["weapons"]
        if w["damage_type"] != DamageType.MELEE
        and w["attempts"] >= MIN_ATTEMPTS
        and w.get("avg_optimal_hit_chance")
    ]
    if not weapons:
        return None

    def loss(weapon: Stats) -> float:
        return 1.0 - weapon["avg_hit_chance"] / weapon["avg_optimal_hit_chance"]

    def evidence(weapon: Stats) -> dict[str, Any]:
        keys = (
            "weapon_id",
            "weapon_name",
            "attempts",
            "optimal_range",
            "avg_distance_gap",
            "avg_hit_chance",
            "avg_optimal_hit_chance",
        )
        return {key: weapon[key] for key in keys}

    improvement = _strongest(
        [
            _candidate(
                loss(w) / RANGE_HIT_LOSS_RATIO,
                FindingKind.ENGAGEMENT_RANGE,
                evidence(w),
                [FindingSuggestion.TACTICS_RANGE, FindingSuggestion.WEAPON],
            )
            for w in weapons
            if loss(w) >= RANGE_HIT_LOSS_RATIO
            and abs(w["avg_distance_gap"]) >= RANGE_MIN_GAP_M
        ]
    )
    if improvement:
        return improvement
    main = max(weapons, key=lambda w: w["attempts"])
    if (
        loss(main) <= RANGE_GOOD_HIT_LOSS_RATIO
        and main["avg_abs_distance_gap"] <= RANGE_GOOD_ABS_GAP_M
    ):
        # 差が 0 のときに、しきい値の2倍とする。
        impact = 2.0 - main["avg_abs_distance_gap"] / RANGE_GOOD_ABS_GAP_M
        return _candidate(impact, FindingKind.ENGAGEMENT_RANGE, evidence(main))
    return None


def _blocked_candidate(stats: Stats) -> _Candidate | None:
    """撃てなかった理由のうち、いちばん多いものを見る. 持ち味は無い."""
    attempts = sum(w["attempts"] for w in stats["weapons"])
    candidates = []
    for reason, suggestions in _BLOCKED_SUGGESTIONS.items():
        blocked = stats["blocked_attacks"][reason]
        count = blocked["count"]
        if count < MIN_BLOCKED_COUNT or count + attempts < MIN_ATTEMPTS:
            continue
        ratio = count / (count + attempts)
        if ratio >= BLOCKED_RATIO:
            candidates.append(
                _candidate(
                    ratio / BLOCKED_RATIO,
                    FindingKind.BLOCKED_ATTACK,
                    {"reason": reason.value, **blocked, "attempts": attempts},
                    suggestions,
                )
            )
    return _strongest(candidates)


def _damage_candidate(stats: Stats) -> _Candidate | None:
    """ビームと実弾の被ダメージを見る. 格闘には耐性が無いため使わない."""
    max_hp = stats.get("max_hp")
    total = sum(taken["damage"] for taken in stats["damage_taken"].values())
    if not max_hp or not total:
        return None
    improvements, strengths = [], []
    for damage_type in (DamageType.BEAM, DamageType.PHYSICAL):
        taken = stats["damage_taken"][damage_type]
        if taken["hits"] < MIN_DAMAGE_HITS:
            continue
        damage = taken["damage"]
        resistance = stats["resistances"][damage_type]
        evidence = {
            "damage_type": damage_type.value,
            **taken,
            "total_damage": total,
            "max_hp": max_hp,
            "resistance": resistance,
        }
        if (
            damage / max_hp >= DAMAGE_HP_RATIO
            and damage / total >= DAMAGE_SHARE
            and resistance < DAMAGE_ENOUGH_RESISTANCE
        ):
            improvements.append(
                _candidate(
                    damage / max_hp / DAMAGE_HP_RATIO,
                    FindingKind.DAMAGE_TYPE,
                    evidence,
                    [FindingSuggestion.MOBILE_SUIT],
                )
            )
        if not 0.0 < resistance < 1.0:
            continue
        # ダメージは耐性を引いた後の値なので、引く前の値に戻す。
        prevented = damage * resistance / (1.0 - resistance)
        if prevented / max_hp >= PREVENTED_HP_RATIO:
            strengths.append(
                _candidate(
                    prevented / max_hp / PREVENTED_HP_RATIO,
                    FindingKind.DAMAGE_TYPE,
                    {**evidence, "prevented_damage": round(prevented)},
                )
            )
    return _strongest(improvements) or _strongest(strengths)


def _battlefield_candidate(stats: Stats) -> _Candidate | None:
    """地形適性と、射撃の命中率に掛かったミノフスキーと環境の倍率を見る."""
    environment = stats["environment"]
    grade = environment["terrain_grade"]
    ranged_attempts = environment["ranged_attempts"]
    impact = 0.0
    suggestions = []

    if sum(w["attempts"] for w in stats["weapons"]) < MIN_ATTEMPTS:
        return None
    speed_loss = 1.0 - TERRAIN_ADAPTABILITY_MODIFIERS.get(grade, 1.0)
    if speed_loss >= TERRAIN_SPEED_LOSS_RATIO:
        impact = speed_loss / TERRAIN_SPEED_LOSS_RATIO
        suggestions.append(FindingSuggestion.MOBILE_SUIT)
    if ranged_attempts >= MIN_ATTEMPTS:
        penalty = 1.0 - (
            environment["avg_minovsky_multiplier"]
            * environment["avg_environment_multiplier"]
        )
        if penalty >= RANGED_PENALTY_RATIO:
            impact = max(impact, penalty / RANGED_PENALTY_RATIO)
            suggestions.append(FindingSuggestion.MELEE_BUILD)
    if suggestions:
        return _candidate(
            impact, FindingKind.BATTLEFIELD, dict(environment), suggestions
        )
    if grade == "S":
        return _candidate(1.0, FindingKind.BATTLEFIELD, dict(environment))
    return None


def dump_build_findings(stats: Stats | None) -> list[dict[str, Any]] | None:
    """`select_build_findings()` の結果を、JSON に書ける形で返す."""
    findings = select_build_findings(stats)
    if findings is None:
        return None
    return [finding.model_dump(mode="json") for finding in findings]


def select_build_findings(stats: Stats | None) -> list[BuildFinding] | None:
    """`compute_build_diagnosis_stats()` の値から、所見を最大 `MAX_FINDINGS` 件選ぶ.

    伸びしろを影響の大きい順に並べ、最後に持ち味を1件だけ置く。
    影響が同じなら、下の種別の順にする。同じ種別は1件しか返さない。

    Returns:
        所見のリスト。伝えることが無ければ空。集計が無い古い結果では None。
    """
    if stats is None:
        return None
    candidates = [
        candidate
        for candidate in (
            _range_candidate(stats),
            _blocked_candidate(stats),
            _damage_candidate(stats),
            _battlefield_candidate(stats),
        )
        if candidate is not None
    ]
    # sorted は安定なので、影響が同じ候補は上の順のまま残る。
    ranked = [
        c.finding for c in sorted(candidates, key=lambda c: c.impact, reverse=True)
    ]
    improvements = [f for f in ranked if f.direction == FindingDirection.IMPROVEMENT]
    strengths = [f for f in ranked if f.direction == FindingDirection.STRENGTH][:1]
    return improvements[: MAX_FINDINGS - len(strengths)] + strengths
