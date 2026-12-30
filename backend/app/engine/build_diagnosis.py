# backend/app/engine/build_diagnosis.py
"""出撃ビルドの診断に使う値を、自機のログから集計する.

攻撃と待機のログの `diagnosis` を読む。値の意味は、書き込む側の
`attack_diagnosis()`・`blocked_attack_diagnosis()` と揃える。
このファイルの関数は DB を使わず、戦闘の結果も変えない。
"""

from collections.abc import Iterable
from enum import StrEnum
from typing import Any

from app.engine.battle_utils import is_melee_weapon
from app.models.models import BattleLog, MobileSuit, Weapon

_ATTEMPT_ACTION_TYPES = ("ATTACK", "MISS")
_DAMAGE_ACTION_TYPES = ("ATTACK", "MELEE_COMBO")
# 同じ理由の待機がこの秒数より空いたら、別の1回として数える。
BLOCKED_ATTACK_GAP_SEC = 1.0


class BlockedReason(StrEnum):
    """攻撃しようとして撃てなかった理由."""

    EN_SHORTAGE = "EN_SHORTAGE"
    OUT_OF_AMMO = "OUT_OF_AMMO"
    COOLDOWN = "COOLDOWN"
    WEAPON_SWITCH = "WEAPON_SWITCH"
    LOS_BLOCKED = "LOS_BLOCKED"


class DamageType(StrEnum):
    """ダメージの属性. 格闘は耐性を無視するため、武器の `type` より優先する."""

    BEAM = "BEAM"
    PHYSICAL = "PHYSICAL"
    MELEE = "MELEE"


def get_damage_type(weapon: Weapon) -> DamageType:
    """武器のダメージの属性を返す."""
    if is_melee_weapon(weapon):
        return DamageType.MELEE
    return DamageType.BEAM if weapon.type == "BEAM" else DamageType.PHYSICAL


def attack_diagnosis(
    weapon: Weapon,
    distance: float,
    hit_chance: float,
    optimal_hit_chance: float,
    minovsky_multiplier: float,
    environment_multiplier: float,
) -> dict[str, Any]:
    """攻撃1回分の `BattleLog.diagnosis` を作る.

    `optimal_hit_chance` は、同じ武器・同じ相手で最適距離にいた場合の命中率 (%)。
    """
    return {
        "damage_type": get_damage_type(weapon).value,
        "hit_chance": round(hit_chance, 1),
        "optimal_hit_chance": round(optimal_hit_chance, 1),
        # 正なら最適距離より遠く、負なら近い。
        "distance_gap": round(distance - weapon.optimal_range, 1),
        "minovsky_multiplier": round(minovsky_multiplier, 3),
        "environment_multiplier": round(environment_multiplier, 3),
    }


def blocked_attack_diagnosis(reason: BlockedReason) -> dict[str, Any]:
    """撃てなかった1ステップ分の `BattleLog.diagnosis` を作る."""
    return {"blocked_reason": reason.value}


def _mean(values: list[float], digits: int = 1) -> float | None:
    return round(sum(values) / len(values), digits) if values else None


def _summarize_weapons(
    player: MobileSuit, attempts: list[BattleLog]
) -> list[dict[str, Any]]:
    """武器ごとの攻撃を、装備順に返す. 使わなかった武器も0回で含める."""
    summaries = []
    for weapon in player.weapons:
        shots = [log for log in attempts if log.weapon_id == weapon.id]
        values = [log.diagnosis for log in shots if log.diagnosis]
        gaps = [v["distance_gap"] for v in values]
        summaries.append(
            {
                "weapon_id": weapon.id,
                "weapon_name": weapon.name,
                "damage_type": get_damage_type(weapon).value,
                "optimal_range": weapon.optimal_range,
                "attempts": len(shots),
                "hits": sum(log.action_type == "ATTACK" for log in shots),
                "avg_hit_chance": _mean([v["hit_chance"] for v in values]),
                "avg_optimal_hit_chance": _mean(
                    [v["optimal_hit_chance"] for v in values]
                ),
                "avg_distance_gap": _mean(gaps),
                # 遠い攻撃と近い攻撃が打ち消し合うため、差の大きさも残す。
                "avg_abs_distance_gap": _mean([abs(gap) for gap in gaps]),
            }
        )
    return summaries


def _summarize_blocked_attacks(
    player_id: str, logs: Iterable[BattleLog]
) -> dict[str, dict[str, int]]:
    """撃てなかった理由ごとに、続いた区間の数とステップ数を返す."""
    summary = {reason.value: {"count": 0, "steps": 0} for reason in BlockedReason}
    last_seen: dict[str, float] = {}
    for log in logs:
        reason = (log.diagnosis or {}).get("blocked_reason")
        if reason is None or str(log.actor_id) != player_id:
            continue
        entry = summary[reason]
        entry["steps"] += 1
        if (
            reason not in last_seen
            or log.timestamp - last_seen[reason] > BLOCKED_ATTACK_GAP_SEC
        ):
            entry["count"] += 1
        last_seen[reason] = log.timestamp
    return summary


def _summarize_damage_taken(
    player_id: str, logs: Iterable[BattleLog]
) -> dict[str, dict[str, int]]:
    """被弾の回数と、耐性を引いた後のダメージを属性ごとに返す.

    コンボの追撃は、ダメージだけを格闘に足す。
    """
    summary = {kind.value: {"hits": 0, "damage": 0} for kind in DamageType}
    for log in logs:
        if (
            log.action_type not in _DAMAGE_ACTION_TYPES
            or str(log.target_id) != player_id
        ):
            continue
        if log.action_type == "MELEE_COMBO":
            entry = summary[DamageType.MELEE.value]
        elif log.diagnosis:
            entry = summary[log.diagnosis["damage_type"]]
            entry["hits"] += 1
        else:
            continue
        entry["damage"] += log.damage or 0
    return summary


def compute_build_diagnosis_stats(
    player: MobileSuit, logs: list[BattleLog], terrain_grade: str
) -> dict[str, Any]:
    """`BattleResult.build_diagnosis_stats` に保存する値を返す.

    Args:
        player: 集計する機体。ID・装備武器・耐性・最大 HP だけを使う。
        logs: バトルの全ログ
        terrain_grade: 戦った環境での自機の地形適性ランク
    """
    player_id = str(player.id)
    attempts = [
        log
        for log in logs
        if log.action_type in _ATTEMPT_ACTION_TYPES and str(log.actor_id) == player_id
    ]
    # ミノフスキーと環境の倍率は射撃にだけ掛かる。
    ranged = [
        log.diagnosis
        for log in attempts
        if log.diagnosis and log.diagnosis["damage_type"] != DamageType.MELEE.value
    ]
    return {
        "weapons": _summarize_weapons(player, attempts),
        "blocked_attacks": _summarize_blocked_attacks(player_id, logs),
        "damage_taken": _summarize_damage_taken(player_id, logs),
        "max_hp": player.max_hp,
        "resistances": {
            DamageType.BEAM.value: player.beam_resistance,
            DamageType.PHYSICAL.value: player.physical_resistance,
        },
        "environment": {
            "terrain_grade": terrain_grade,
            "ranged_attempts": len(ranged),
            "avg_minovsky_multiplier": _mean(
                [v["minovsky_multiplier"] for v in ranged], 3
            ),
            "avg_environment_multiplier": _mean(
                [v["environment_multiplier"] for v in ranged], 3
            ),
        },
    }
