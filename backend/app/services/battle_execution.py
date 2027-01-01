# backend/app/services/battle_execution.py
"""ルーム戦の機体組み立てと戦闘実行を行う.

どの関数も DB セッションを使わない。
"""

import random
import uuid
from dataclasses import dataclass
from typing import Any

from app.engine import combat
from app.engine.battle_digest import compute_unit_kills
from app.engine.battle_unit import to_battle_units
from app.engine.battle_utils import serialize_obstacles
from app.engine.calculator import UnitPilot
from app.engine.firing_exposure import FiringExposureConfig
from app.engine.objectives import BattleObjective, ObjectiveResult
from app.engine.rng import seed_numpy_rngs
from app.engine.simulation import BattleSimulator
from app.engine.suppression import SuppressionConfig
from app.engine.unit_roles import UnitAssignment
from app.models.models import MobileSuit, RetreatPoint, Vector3, Weapon
from app.services.theater_service import BattleConditions

# 1 step は 0.1 秒。
DEFAULT_MAX_STEPS = 3000


@dataclass
class BattleOutcome:
    """戦闘を実行した結果."""

    simulator: BattleSimulator
    player_win: bool
    kills: int
    """プレイヤー機自身の撃墜数。チーム全体の撃墜数ではない。"""
    steps_used: int
    objective_result: ObjectiveResult | None = None
    """プレイヤー機のチームから見た作戦の結果。`player_win` はこの結果から決める。"""


def snapshot_to_mobile_suit(snapshot: dict) -> MobileSuit:
    """機体のスナップショットから `MobileSuit` を組み立てる.

    `snapshot` 内の位置・速度・武器・ID は、モデルの型に置き換えて書き戻す。
    書き換えをやめると、バッチが保存する `BattleResult.ms_snapshot` が変わる。
    元の dict を残したいときは、コピーを渡す。
    """
    if "position" in snapshot and isinstance(snapshot["position"], dict):
        snapshot["position"] = Vector3(**snapshot["position"])
    if "velocity" in snapshot and isinstance(snapshot["velocity"], dict):
        snapshot["velocity"] = Vector3(**snapshot["velocity"])
    if "weapons" in snapshot and isinstance(snapshot["weapons"], list):
        snapshot["weapons"] = [
            Weapon(**w) if isinstance(w, dict) else w for w in snapshot["weapons"]
        ]
    # model_dump(mode="json") 経由のスナップショットは id が str になる。
    if "id" in snapshot and isinstance(snapshot["id"], str):
        snapshot["id"] = uuid.UUID(snapshot["id"])
    ms_fields = set(MobileSuit.model_fields.keys())
    filtered = {k: v for k, v in snapshot.items() if k in ms_fields}
    mobile_suit = MobileSuit(**filtered)
    mobile_suit.normalize_parts()
    return mobile_suit


def resolve_team_id(unit: MobileSuit) -> str:
    """ユニットの所属チームを返す.

    チーム未所属（ソロ参加）のユニットは、ユニット ID を 1 人チームの ID とする。
    """
    return unit.team_id or str(unit.id)


def prepare_battle_units(
    player_snapshot: dict, enemy_snapshots: list[dict]
) -> tuple[MobileSuit, list[MobileSuit]]:
    """スナップショットからプレイヤー機と敵機を組み立てる.

    ルーム内の他プレイヤーも敵機として扱う。`team_id` が None のユニットには
    ユニット ID を設定する。
    """
    player_unit = snapshot_to_mobile_suit(player_snapshot)
    player_unit.side = "PLAYER"

    enemy_units = []
    for snapshot in enemy_snapshots:
        enemy_unit = snapshot_to_mobile_suit(snapshot)
        enemy_unit.side = "ENEMY"
        enemy_units.append(enemy_unit)

    for unit in [player_unit, *enemy_units]:
        if unit.team_id is None:
            unit.team_id = str(unit.id)

    return player_unit, enemy_units


def seed_battle_rngs(seed: int) -> None:
    """戦闘で使う乱数をすべて固定する.

    同じシード・同じユニットで `run_battle()` を呼ぶと、同じログになる。
    部位選択は `random` と別の RNG を使うため、個別に固定する。
    """
    random.seed(seed)
    combat._part_hit_rng.seed(seed)
    seed_numpy_rngs(seed)


def run_battle(
    player_unit: MobileSuit,
    enemy_units: list[MobileSuit],
    conditions: BattleConditions | None = None,
    max_steps: int = DEFAULT_MAX_STEPS,
    objective: BattleObjective | None = None,
    retreat_points: list[RetreatPoint] | None = None,
    unit_assignments: dict[str, UnitAssignment] | None = None,
    suppression: SuppressionConfig | None = None,
    firing_exposure: FiringExposureConfig | None = None,
    unit_pilots: dict[str, UnitPilot] | None = None,
) -> BattleOutcome:
    """戦闘を決着まで実行する.

    渡したユニットの HP 等は、戦闘後の状態に書き換わる。

    Args:
        player_unit: 勝敗と撃墜数を判定する機体。
        enemy_units: プレイヤー機以外の全ユニット。味方チームの機体も含む。
        conditions: 戦域の条件。省略時は既定の条件（宇宙・濃度0）を使う。
        max_steps: 決着しないときに打ち切るステップ数。
        objective: 作戦目標。省略時は殲滅とする。
        retreat_points: 撤退ポイント。省略時は無し。
        unit_assignments: ユニット ID（str）→ ロールと所属小隊。省略時は全機ロールなし。
        suppression: 射撃の制圧の係数。省略時は制圧なし。
        firing_exposure: 発砲による露見の係数。省略時は既定の係数を使う。
        unit_pilots: ユニット ID（str）→ パイロットの能力値とスキル。含まれない機体は、
            性格ごとの能力値を使い、スキルは持たない。

    Returns:
        プレイヤー機のチームから見て作戦が成功すれば `player_win` が真になる。
    """
    conditions = conditions or BattleConditions()
    simulator = BattleSimulator(
        *to_battle_units(player_unit, enemy_units),
        objective=objective,
        retreat_points=retreat_points,
        unit_assignments=unit_assignments,
        suppression=suppression,
        firing_exposure=firing_exposure,
        unit_pilots=unit_pilots,
        **conditions.simulator_kwargs(),
    )

    steps_used = 0
    for _ in range(max_steps):
        if simulator.is_finished:
            break
        simulator.step()
        steps_used += 1

    objective_result = simulator.evaluate_objective(player_unit.team_id)
    kills = compute_unit_kills(simulator.logs, player_unit.id)

    return BattleOutcome(
        simulator=simulator,
        player_win=objective_result.is_success,
        kills=kills,
        steps_used=steps_used,
        objective_result=objective_result,
    )


def build_battlefield_view_fields(simulator: BattleSimulator) -> dict[str, Any]:
    """`BattleResult` の `obstacles_info`・`map_bounds` を組み立てる.

    ルーム内の全プレイヤーで同じ値になる。
    """
    return {
        "obstacles_info": serialize_obstacles(simulator.obstacles),
        "map_bounds": list(simulator.map_bounds),
    }


def build_unit_view_fields(
    entry_unit: MobileSuit, units: list[MobileSuit]
) -> dict[str, Any]:
    """`BattleResult` の `player_info`・`enemies_info` を組み立てる.

    Args:
        entry_unit: 結果を受け取るプレイヤーの機体。`player_info` になる。
        units: 戦闘に参加した全ユニット。`entry_unit` と ID が同じユニットを
            除いて `enemies_info` にする。
    """
    return {
        "player_info": entry_unit.model_dump(),
        "enemies_info": [
            u.model_dump() for u in units if str(u.id) != str(entry_unit.id)
        ],
    }
