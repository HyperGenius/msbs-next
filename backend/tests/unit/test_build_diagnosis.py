"""Tests for app.engine.build_diagnosis."""

import uuid
from typing import Any
from unittest.mock import patch

import numpy as np
import pytest

from app.engine.build_diagnosis import (
    BlockedReason,
    DamageType,
    blocked_attack_diagnosis,
    compute_build_diagnosis_stats,
    get_damage_type,
)
from app.engine.replay_log import to_replay_logs
from app.engine.simulation import BattleSimulator
from app.models.models import BattleLog, MobileSuit, Vector3, Weapon

_ENEMY_ID = uuid.uuid4()


def _weapon(weapon_id: str = "rifle", **overrides: Any) -> Weapon:
    params: dict[str, Any] = {
        "id": weapon_id,
        "name": weapon_id,
        "power": 10,
        "range": 800,
        "accuracy": 70,
        "type": "BEAM",
        "optimal_range": 400,
    }
    return Weapon(**{**params, **overrides})


def _suit(side: str = "PLAYER", **overrides: Any) -> MobileSuit:
    params: dict[str, Any] = {
        "id": uuid.uuid4(),
        "name": side,
        "max_hp": 1000,
        "current_hp": 1000,
        "side": side,
        "weapons": [_weapon()],
    }
    return MobileSuit(**{**params, **overrides})


def _log(actor: uuid.UUID, action_type: str, **overrides: Any) -> BattleLog:
    params: dict[str, Any] = {
        "timestamp": 0.0,
        "actor_id": actor,
        "action_type": action_type,
        "message": "test",
        "position_snapshot": Vector3(),
    }
    return BattleLog(**{**params, **overrides})


def _shot(gap: float, hit_chance: float = 50.0, **overrides: Any) -> dict[str, Any]:
    return {
        "damage_type": "BEAM",
        "hit_chance": hit_chance,
        "optimal_hit_chance": hit_chance + 10.0,
        "distance_gap": gap,
        "minovsky_multiplier": 0.8,
        "environment_multiplier": 1.0,
        **overrides,
    }


@pytest.mark.parametrize(
    ("weapon", "expected"),
    [
        (_weapon(type="BEAM"), DamageType.BEAM),
        (_weapon(type="PHYSICAL"), DamageType.PHYSICAL),
        (_weapon(type="BEAM", is_melee=True), DamageType.MELEE),
        (_weapon(type="BEAM", weapon_type="MELEE"), DamageType.MELEE),
    ],
)
def test_damage_type_puts_melee_first(weapon: Weapon, expected: DamageType) -> None:
    """格闘武器は、武器の属性に関わらず格闘になる."""
    assert get_damage_type(weapon) == expected


def test_weapons_are_summarized_in_equipped_order() -> None:
    """遠い・近いの向きと差の大きさを分けて平均し、使わない武器も残す."""
    player = _suit(weapons=[_weapon("unused"), _weapon("rifle")])
    logs = [
        _log(player.id, "ATTACK", weapon_id="rifle", diagnosis=_shot(100.0, 60.0)),
        _log(player.id, "MISS", weapon_id="rifle", diagnosis=_shot(-50.0, 30.0)),
        _log(_ENEMY_ID, "ATTACK", weapon_id="rifle", diagnosis=_shot(999.0)),
    ]

    unused, rifle = compute_build_diagnosis_stats(player, logs, "A")["weapons"]

    assert (unused["attempts"], unused["avg_hit_chance"]) == (0, None)
    assert (rifle["attempts"], rifle["hits"]) == (2, 1)
    assert rifle["avg_hit_chance"] == 45.0
    assert rifle["avg_optimal_hit_chance"] == 55.0
    assert rifle["avg_distance_gap"] == 25.0
    assert rifle["avg_abs_distance_gap"] == 75.0


def test_blocked_attacks_count_separate_stretches() -> None:
    """続いた待機は1回、間が空いた待機は別の1回と数え、敵の待機は数えない."""
    player = _suit()
    en = blocked_attack_diagnosis(BlockedReason.EN_SHORTAGE)
    logs = [
        _log(player.id, "WAIT", timestamp=t, diagnosis=en) for t in (1.0, 1.1, 1.2, 5.0)
    ]
    logs.append(_log(_ENEMY_ID, "WAIT", diagnosis=en))

    blocked = compute_build_diagnosis_stats(player, logs, "A")["blocked_attacks"]

    assert blocked["EN_SHORTAGE"] == {"count": 2, "steps": 4}
    assert blocked["LOS_BLOCKED"] == {"count": 0, "steps": 0}


def test_damage_taken_adds_combo_damage_without_counting_a_hit() -> None:
    """コンボの追撃は、格闘のダメージだけを増やす."""
    player = _suit(beam_resistance=0.2)
    melee = _shot(0.0, damage_type="MELEE")
    logs = [
        _log(_ENEMY_ID, "ATTACK", target_id=player.id, damage=30, diagnosis=_shot(0.0)),
        _log(_ENEMY_ID, "ATTACK", target_id=player.id, damage=50, diagnosis=melee),
        _log(_ENEMY_ID, "MELEE_COMBO", target_id=player.id, damage=20),
        _log(player.id, "ATTACK", target_id=_ENEMY_ID, damage=99, diagnosis=_shot(0.0)),
    ]

    stats = compute_build_diagnosis_stats(player, logs, "A")

    assert stats["damage_taken"] == {
        "BEAM": {"hits": 1, "damage": 30},
        "PHYSICAL": {"hits": 0, "damage": 0},
        "MELEE": {"hits": 1, "damage": 70},
    }
    assert stats["resistances"] == {"BEAM": 0.2, "PHYSICAL": 0.0}
    assert stats["max_hp"] == 1000


def test_environment_multipliers_ignore_melee() -> None:
    """ミノフスキーと環境の倍率は、射撃だけで平均する."""
    player = _suit()
    logs = [
        _log(player.id, "MISS", diagnosis=_shot(0.0, minovsky_multiplier=0.6)),
        _log(player.id, "MISS", diagnosis=_shot(0.0, minovsky_multiplier=0.8)),
        _log(
            player.id,
            "MISS",
            diagnosis=_shot(0.0, damage_type="MELEE", minovsky_multiplier=1.0),
        ),
    ]

    environment = compute_build_diagnosis_stats(player, logs, "C")["environment"]

    assert environment == {
        "terrain_grade": "C",
        "ranged_attempts": 2,
        "avg_minovsky_multiplier": 0.7,
        "avg_environment_multiplier": 1.0,
    }


def test_no_logs_gives_empty_stats() -> None:
    """攻撃も被弾も無い戦闘では、回数が0、平均が null になる."""
    stats = compute_build_diagnosis_stats(_suit(), [], "A")

    assert stats["weapons"][0]["avg_distance_gap"] is None
    assert stats["environment"]["avg_minovsky_multiplier"] is None


def _attack(sim: BattleSimulator, actor: MobileSuit, target: MobileSuit) -> None:
    distance = float(
        np.linalg.norm(target.position.to_numpy() - actor.position.to_numpy())
    )
    sim._process_attack(
        actor, target, distance, actor.position.to_numpy(), actor.weapons[0]
    )


def _sim(weapon: Weapon) -> tuple[BattleSimulator, MobileSuit, MobileSuit]:
    player = _suit(weapons=[weapon])
    enemy = _suit("ENEMY")
    sim = BattleSimulator(player, [enemy], minovsky_density=1.0)
    sim.obstacles = []
    player.position = Vector3(x=0, y=0, z=0)
    enemy.position = Vector3(x=300, y=0, z=0)
    sim.unit_resources[str(player.id)]["body_heading_deg"] = 0.0
    sim.logs.clear()
    return sim, player, enemy


@pytest.mark.parametrize("roll", [0.0, 100.0], ids=["hit", "miss"])
def test_engine_records_attack_values(roll: float) -> None:
    """命中でも外れでも、攻撃ログに診断用の値が残り、配信用ログには出ない."""
    sim, player, enemy = _sim(_weapon())
    with patch("app.engine.combat.random.uniform", return_value=roll):
        _attack(sim, player, enemy)

    (log,) = [log for log in sim.logs if log.action_type in ("ATTACK", "MISS")]
    assert log.diagnosis is not None
    assert log.diagnosis["damage_type"] == "BEAM"
    assert log.diagnosis["distance_gap"] == -100.0
    optimal, _, _ = sim._estimate_hit_chance(player, enemy, player.weapons[0], 400.0)
    # 相手が回避ステップをした攻撃では、最適距離の命中率にも同じ倍率が掛かる。
    step_multiplier = (log.details or {}).get("step_hit_multiplier", 1.0)
    assert log.diagnosis["optimal_hit_chance"] == pytest.approx(
        optimal * step_multiplier, abs=0.1
    )
    assert log.diagnosis["minovsky_multiplier"] == pytest.approx(0.8)
    assert all("diagnosis" not in line for line in to_replay_logs(sim.logs))


@pytest.mark.parametrize(
    ("weapon", "state", "resources", "expected"),
    [
        (_weapon(en_cost=10), {}, {"current_en": 0}, "EN_SHORTAGE"),
        (_weapon(max_ammo=5), {"current_ammo": 0}, {}, "OUT_OF_AMMO"),
        (_weapon(), {"cooldown_remaining_sec": 1.0}, {}, "COOLDOWN"),
    ],
)
def test_engine_records_blocked_reason(
    weapon: Weapon, state: dict, resources: dict, expected: str
) -> None:
    """撃てなかった待機ログに理由が残る."""
    sim, player, enemy = _sim(weapon)
    unit_resources = sim.unit_resources[str(player.id)]
    sim._get_or_init_weapon_state(weapon, unit_resources).update(state)
    unit_resources.update(resources)

    _attack(sim, player, enemy)

    assert [log.diagnosis for log in sim.logs] == [{"blocked_reason": expected}]


def test_engine_records_los_block() -> None:
    """射線切れのログに理由が残る."""
    sim, player, enemy = _sim(_weapon())
    sim.obstacles = [object()]  # type: ignore[list-item]
    with patch("app.engine.combat.has_los", return_value=False):
        _attack(sim, player, enemy)

    assert [log.diagnosis for log in sim.logs] == [{"blocked_reason": "LOS_BLOCKED"}]


def test_engine_records_weapon_switch() -> None:
    """武装切替中の待機ログに理由が残る."""
    sim, player, enemy = _sim(_weapon())
    sim.unit_resources[str(player.id)]["weapon_switch_lock_remaining_sec"] = 0.5
    pos_player, pos_enemy = player.position.to_numpy(), enemy.position.to_numpy()

    sim._handle_weapon_switch_lock(
        player, enemy, "ATTACK", pos_player, pos_enemy, pos_enemy, 300.0, 0.1
    )

    waits = [log.diagnosis for log in sim.logs if log.action_type == "WAIT"]
    assert waits == [{"blocked_reason": "WEAPON_SWITCH"}]
