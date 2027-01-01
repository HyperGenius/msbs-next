# backend/app/engine/decision_timing.py
"""行動とターゲットの判断を、パイロットの反応速度に応じた間隔で行うミックスイン."""

import math
import uuid
from dataclasses import dataclass

from app.engine.battle_utils import is_melee_weapon
from app.engine.calculator import PilotStats, calculate_decision_interval_sec
from app.engine.constants import MELEE_LUNGE_REACH
from app.models.models import MobileSuit

# `elapsed_time` は 0.1 の足し算で誤差がたまる。判断が 1 ステップ遅れないための余裕 (s)。
_TIME_EPSILON = 1e-6
# 最初の判断の周期を機体ごとにずらす割合。黄金比なら、何機いても偏らない。
_PHASE_STEP = (math.sqrt(5.0) - 1.0) / 2.0


@dataclass
class DecisionState:
    """直近の判断と、次に判断する時刻."""

    target_id: uuid.UUID
    next_at: float
    # 最後に判断したか、判断を続けたステップ
    step: int
    # 判断したときに、自機を格闘の間合いに入れていた敵
    melee_threat_ids: frozenset[uuid.UUID]
    interrupted: bool = False


class DecisionTimingMixin:
    """判断の間隔と、間隔を待たずに判断し直す条件を管理する."""

    # BattleSimulator が提供する属性（mypy 向けの型宣言のみ）
    unit_resources: dict
    unit_pilot_stats: dict[str, PilotStats]
    team_detected_units: dict[str, set]
    elapsed_time: float
    _step_count: int
    _units_by_id: dict[uuid.UUID, MobileSuit]
    _unit_order_index: dict[uuid.UUID, int]
    _fuzzy_target_cache: dict[str, tuple[int, MobileSuit | None]]

    def _hold_decision(self, unit: MobileSuit) -> bool:
        """前回の行動とターゲットを続けるなら、ターゲットを引き継いで True を返す.

        False なら、呼び出し元は判断し直す。
        """
        state: DecisionState | None = self.unit_resources[unit.id_str].get("decision")
        if (
            state is None
            or state.interrupted
            or state.step != self._step_count - 1
            or self.elapsed_time + _TIME_EPSILON >= state.next_at
        ):
            return False
        target = self._units_by_id.get(state.target_id)
        if (
            target is None
            or target.current_hp <= 0
            or target.id not in self.team_detected_units.get(unit.team_id or "", ())
            or self._melee_threat_ids(unit) - state.melee_threat_ids
        ):
            return False
        state.step = self._step_count
        self._fuzzy_target_cache[unit.id_str] = (self._step_count, target)
        return True

    def _schedule_decision(self, unit: MobileSuit, target: MobileSuit | None) -> None:
        """判断の結果を記録し、次に判断する時刻を決める.

        ターゲットが無ければ間隔を空けない。見つけた敵にすぐ対応するため。
        """
        resources = self.unit_resources[unit.id_str]
        if target is None:
            resources["decision"] = None
            return
        now = float(self.elapsed_time)
        pilot = self.unit_pilot_stats.get(unit.id_str, PilotStats())
        interval = calculate_decision_interval_sec(pilot.ref)
        previous: DecisionState | None = resources.get("decision")
        if previous is None:
            order = self._unit_order_index.get(unit.id, 0)
            next_at = now + interval * ((order + 1) * _PHASE_STEP % 1.0)
        else:
            # 予定時刻から数える。ステップの途中の端数を捨てると、REF 1 の差が消えるため。
            next_at = previous.next_at + interval
            is_on_schedule = previous.next_at <= now + _TIME_EPSILON < next_at
            if previous.interrupted or not is_on_schedule:
                next_at = now + interval
        resources["decision"] = DecisionState(
            target_id=target.id,
            next_at=next_at,
            step=self._step_count,
            melee_threat_ids=self._melee_threat_ids(unit),
        )

    def _interrupt_decision(self, unit: MobileSuit) -> None:
        """次のステップで、間隔を待たずに判断し直させる."""
        state: DecisionState | None = self.unit_resources[unit.id_str].get("decision")
        if state is not None:
            state.interrupted = True

    def _melee_threat_ids(self, unit: MobileSuit) -> frozenset[uuid.UUID]:
        """自機を格闘の間合いに入れている、発見済みの敵の ID を返す."""
        pos = unit.position
        threats = []
        for enemy_id in self.team_detected_units.get(unit.team_id or "", ()):
            enemy = self._units_by_id.get(enemy_id)
            if enemy is None or enemy.current_hp <= 0:
                continue
            other = enemy.position
            distance = math.dist((pos.x, pos.y, pos.z), (other.x, other.y, other.z))
            if distance <= MELEE_LUNGE_REACH and any(
                is_melee_weapon(w) and distance <= w.range for w in enemy.weapons
            ):
                threats.append(enemy_id)
        return frozenset(threats)
