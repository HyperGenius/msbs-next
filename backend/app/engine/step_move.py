# backend/app/engine/step_move.py
"""短い一定速の移動（回避ステップ・踏み込み・バックステップ）のミックスイン.

空きの判定は XZ 平面で行う。機体・障害物は円として扱う。
"""

import math
import random
import uuid
from dataclasses import dataclass
from typing import NamedTuple

import numpy as np

from app.engine.battle_utils import en_log_details, is_melee_weapon
from app.engine.calculator import PilotStats, calculate_step_chance
from app.engine.constants import (
    MELEE_LUNGE_MIN_DISTANCE,
    OBSTACLE_MIN_CLEARANCE,
    STEP_COOLDOWN_SEC,
    STEP_DISTANCE,
    STEP_DURATION_SEC,
    STEP_EN_COST,
    STEP_HIT_REDUCTION,
    STEP_KITING_EFFECT,
    STEP_MIN_OPEN_RATIO,
    STEP_UNIT_GAP,
)
from app.engine.facing import is_unit_backpedaling
from app.models.models import BattleLog, MobileSuit, Obstacle, Vector3

STEP_EVADE = "EVADE"
STEP_LUNGE = "LUNGE"
STEP_BACKSTEP = "BACKSTEP"

_STEP_MESSAGES = {
    STEP_EVADE: "が回避ステップで身をかわす",
    STEP_LUNGE: "が一気に踏み込む",
    STEP_BACKSTEP: "がバックステップで離れる",
}
_BLOCKED_MESSAGES = {
    STEP_EVADE: "は囲まれて回避ステップを踏めない",
    STEP_BACKSTEP: "は退路を塞がれて離れられない",
}
# 相手から見て後ろを 0 度とした角度。正は、相手を向いた機体の右。
_EVADE_ANGLES = {
    "LEFT": -90.0,
    "RIGHT": 90.0,
    "BACK_LEFT": -45.0,
    "BACK_RIGHT": 45.0,
}
_BACKSTEP_ANGLES = {"BACK": 0.0}
_BACKSTEP_DIAGONAL_ANGLES = {"BACK_LEFT": -45.0, "BACK_RIGHT": 45.0}

# 移動量の丸め誤差で、着地の直前に塞がったと判定しないための余裕 (m)。
_DISTANCE_EPS = 1e-3
# 相手の移動先を求める反復の回数。相手はステップより遅く、数回で収束する。
_LEAD_ITERATIONS = 4


class StepPlan(NamedTuple):
    """ステップの向きと、その向きの空き."""

    direction_name: str
    direction: np.ndarray
    distance: float
    open_ratio: float

    @property
    def is_blocked(self) -> bool:
        """狭すぎてステップできないかを返す."""
        return self.open_ratio < STEP_MIN_OPEN_RATIO


@dataclass
class StepMotion:
    """予約済み、または実行中のステップ."""

    kind: str
    plan: StepPlan
    speed: float
    remaining: float
    destination: np.ndarray
    """着地点。他の機体は、ここを埋まっているとみなす。"""
    opponent_id: uuid.UUID
    resume_velocity: np.ndarray
    """ステップを終えた後の速度。"""
    weapon_id: str | None = None
    """踏み込んだ後に斬る武器。踏み込み以外は None。"""
    started: bool = False

    @property
    def is_finished(self) -> bool:
        """着地点まで動き終えたかを返す."""
        return self.remaining <= _DISTANCE_EPS

    @property
    def is_committed(self) -> bool:
        """行動を選び直さず、続けるべき動きの途中かを返す."""
        if self.kind == STEP_EVADE:
            return False
        # 踏み込みは、動き終えた後の斬撃までが一続きになる。
        return self.kind == STEP_LUNGE or not self.is_finished


def step_hit_multiplier(plan: StepPlan | None, *, is_kiting: bool = False) -> float:
    """回避ステップを踏む機体への命中率に掛ける係数を返す. 踏まなければ 1.0.

    空いているほど小さくなる。引き撃ち中（`is_kiting`）は下げる割合を弱める。
    """
    if plan is None:
        return 1.0
    effect = STEP_KITING_EFFECT if is_kiting else 1.0
    return 1.0 - STEP_HIT_REDUCTION * effect * plan.open_ratio


def _flat(vector: np.ndarray) -> np.ndarray:
    return np.array([float(vector[0]), 0.0, float(vector[2])])


def rotate_flat(direction: np.ndarray, angle_deg: float) -> np.ndarray:
    """XZ 平面で向きを回す. 角度の向きは機体の向き（`body_heading_deg`）と同じ."""
    angle = math.radians(angle_deg)
    cos, sin = math.cos(angle), math.sin(angle)
    x, z = float(direction[0]), float(direction[2])
    return np.array([x * cos - z * sin, 0.0, x * sin + z * cos])


def distance_to_circle(
    pos: np.ndarray, direction: np.ndarray, center: np.ndarray, radius: float
) -> float:
    """`direction` へ進んで円に入るまでの距離を返す. 入らなければ無限大.

    すでに円の中にいるときは、中心へ近づく向きだけを塞がっているとみなす。
    """
    dx, dz = float(center[0] - pos[0]), float(center[2] - pos[2])
    along = dx * float(direction[0]) + dz * float(direction[2])
    if along <= 1e-6:
        return math.inf
    distance_sq = dx * dx + dz * dz
    if distance_sq < radius * radius - 1e-6:
        return 0.0
    half_chord_sq = radius * radius - (distance_sq - along * along)
    if half_chord_sq <= 0.0:
        return math.inf
    return max(0.0, along - math.sqrt(half_chord_sq))


class StepMoveMixin:
    """回避ステップ・踏み込み・バックステップの判定と移動のミックスイン."""

    # BattleSimulator が提供するインスタンス属性 (mypy 向け型宣言のみ; 実体は simulation.py)
    units: list[MobileSuit]
    obstacles: list[Obstacle]
    map_bounds: tuple[float, float]
    unit_resources: dict
    unit_pilot_stats: dict[str, PilotStats]
    logs: list[BattleLog]
    elapsed_time: float

    # ------------------------------------------------------------------
    # 空きの判定
    # ------------------------------------------------------------------

    def _open_distance(
        self,
        unit: MobileSuit,
        direction: np.ndarray,
        max_distance: float,
        *,
        include_reserved: bool = True,
        ignored: MobileSuit | None = None,
    ) -> float:
        """`direction` へ、塞がれずに動ける距離を `max_distance` を上限に返す.

        `include_reserved` が真なら、他の機体が予約した着地点も塞がっているとみなす。
        `ignored` の機体は、塞いでいるとみなさない。
        """
        pos = unit.position.to_numpy()
        limit = min(max_distance, self._distance_to_boundary(pos, direction))
        for obs in self.obstacles:
            limit = min(
                limit,
                distance_to_circle(
                    pos,
                    direction,
                    obs.position.to_numpy(),
                    obs.radius + OBSTACLE_MIN_CLEARANCE,
                ),
            )
        for other in self.units:
            resources = self.unit_resources[str(other.id)]
            if (
                other.id == unit.id
                or other is ignored
                or other.current_hp <= 0
                or resources.get("status") == "RETREATED"
            ):
                continue
            centers = [other.position.to_numpy()]
            step: StepMotion | None = resources.get("step")
            if include_reserved and step is not None:
                centers.append(step.destination)
            for center in centers:
                limit = min(
                    limit, distance_to_circle(pos, direction, center, STEP_UNIT_GAP)
                )
        return max(0.0, limit)

    def _distance_to_boundary(self, pos: np.ndarray, direction: np.ndarray) -> float:
        """マップの境界までの距離を返す. すでに外にいれば、外へ向かう向きは 0 とする."""
        map_min, map_max = self.map_bounds
        limit = math.inf
        for axis in (0, 2):
            speed = float(direction[axis])
            if abs(speed) < 1e-9:
                continue
            edge = map_max if speed > 0.0 else map_min
            limit = min(limit, max(0.0, (edge - float(pos[axis])) / speed))
        return limit

    def _best_step_plan(
        self, unit: MobileSuit, opponent: MobileSuit, angles: dict[str, float]
    ) -> StepPlan:
        """`angles` のうち最も空いている向きを返す. 同じ空きなら乱数で選ぶ."""
        away = _flat(unit.position.to_numpy() - opponent.position.to_numpy())
        norm = float(np.linalg.norm(away))
        away = away / norm if norm > 1e-6 else np.array([1.0, 0.0, 0.0])
        plans = []
        for name, angle in angles.items():
            # 後ろを向いて角度を測るため、左右の符号が逆になる。
            direction = rotate_flat(away, -angle)
            distance = self._open_distance(unit, direction, STEP_DISTANCE)
            plans.append(StepPlan(name, direction, distance, distance / STEP_DISTANCE))
        best = max(plan.open_ratio for plan in plans)
        candidates = [plan for plan in plans if plan.open_ratio >= best - 1e-9]
        return candidates[0] if len(candidates) == 1 else random.choice(candidates)

    # ------------------------------------------------------------------
    # ステップの開始
    # ------------------------------------------------------------------

    def _plan_evasive_step(
        self, unit: MobileSuit, attacker: MobileSuit
    ) -> StepPlan | None:
        """狙われた機体の回避ステップを決める. 命中判定の直前に呼ぶ.

        全方向が塞がっていれば、その空き率をログに残す。
        ブースト中はステップより長く速く動いているため、ステップしない。

        Returns:
            ステップの計画。ステップしないなら None。
        """
        resources = self.unit_resources[str(unit.id)]
        if (
            unit.current_hp <= 0
            or resources.get("status") == "RETREATED"
            or resources.get("step") is not None
            or resources.get("knockback") is not None
            or resources.get("is_boosting", False)
            or resources["current_en"] < STEP_EN_COST
            or self.elapsed_time < resources.get("step_cooldown_until", 0.0)
        ):
            return None
        pilot = self.unit_pilot_stats.get(str(unit.id), PilotStats())
        if random.random() >= calculate_step_chance(pilot.ref):
            return None
        plan = self._best_step_plan(unit, attacker, _EVADE_ANGLES)
        if plan.is_blocked:
            self._log_step_blocked(unit, attacker, STEP_EVADE, plan)
            return None
        return plan

    def _is_kiting(self, unit: MobileSuit) -> bool:
        """射撃武器を構え、後退しながら攻撃している（引き撃ち中）かを返す.

        逃走・撤退・仕切り直しで離れる機体と、格闘武器を構えた機体は含めない。
        """
        resources = self.unit_resources[str(unit.id)]
        if resources.get("current_action") != "ATTACK" or resources.get("fleeing"):
            return False
        active_weapon_id = resources.get("active_weapon_id")
        weapon = next(
            (w for w in unit.weapons if w.id == active_weapon_id),
            unit.get_active_weapon(),
        )
        return (
            weapon is not None
            and not is_melee_weapon(weapon)
            and is_unit_backpedaling(resources)
        )

    def _start_evasive_step(
        self, unit: MobileSuit, attacker: MobileSuit, plan: StepPlan | None
    ) -> None:
        """回避ステップを予約し、EN と再使用待ちを消費する. 動くのは自分の行動から.

        命中判定の後に呼ぶ。命中しても動くが、撃破されていれば何もしない。
        """
        if plan is None or unit.current_hp <= 0:
            return
        resources = self.unit_resources[str(unit.id)]
        resources["current_en"] -= STEP_EN_COST
        resources["step_cooldown_until"] = self.elapsed_time + STEP_COOLDOWN_SEC
        self._set_step(
            unit,
            attacker,
            STEP_EVADE,
            plan,
            speed=plan.distance / STEP_DURATION_SEC,
            resume_velocity=resources["velocity_vec"],
        )

    def _start_lunge(
        self, unit: MobileSuit, target: MobileSuit, weapon_id: str
    ) -> bool:
        """斬る間合いまでの踏み込みを始める. 近すぎるか塞がっていれば False.

        下がる相手にも届くよう、着くころの相手の位置へ向かう。
        """
        toward = self._lead_vector(unit, target, STEP_DISTANCE / STEP_DURATION_SEC)
        distance = float(np.linalg.norm(toward))
        gap = distance - STEP_UNIT_GAP
        if gap < MELEE_LUNGE_MIN_DISTANCE:
            return False
        direction = toward / distance
        # 斬る相手は着くころには動いている。実際に近づきすぎたら、進める途中で止まる。
        open_distance = self._open_distance(unit, direction, gap, ignored=target)
        plan = StepPlan("FORWARD", direction, open_distance, open_distance / gap)
        if plan.is_blocked:
            return False
        self._set_step(
            unit,
            target,
            STEP_LUNGE,
            plan,
            speed=STEP_DISTANCE / STEP_DURATION_SEC,
            resume_velocity=np.zeros(3),
            weapon_id=weapon_id,
        )
        return True

    def _lead_vector(
        self, unit: MobileSuit, target: MobileSuit, speed: float
    ) -> np.ndarray:
        """`speed` で近づいたとき、着くころの相手の位置へのベクトルを返す."""
        current = _flat(target.position.to_numpy() - unit.position.to_numpy())
        target_velocity = self.unit_resources[str(target.id)]["velocity_vec"]
        lead = current
        for _ in range(_LEAD_ITERATIONS):
            travel = max(0.0, float(np.linalg.norm(lead)) - STEP_UNIT_GAP)
            lead = current + _flat(target_velocity) * (travel / speed)
        return lead

    def _start_backstep(self, unit: MobileSuit, target: MobileSuit) -> bool:
        """斬った後のバックステップを始める. 塞がっていれば False を返し、その場に残す.

        真後ろを優先し、塞がっているときだけ斜め後ろを使う。
        """
        plan = self._best_step_plan(unit, target, _BACKSTEP_ANGLES)
        if plan.is_blocked:
            diagonal = self._best_step_plan(unit, target, _BACKSTEP_DIAGONAL_ANGLES)
            plan = max(plan, diagonal, key=lambda p: p.open_ratio)
        if plan.is_blocked:
            self._log_step_blocked(unit, target, STEP_BACKSTEP, plan)
            return False
        self._set_step(
            unit,
            target,
            STEP_BACKSTEP,
            plan,
            speed=plan.distance / STEP_DURATION_SEC,
            resume_velocity=np.zeros(3),
        )
        return True

    def _set_step(
        self,
        unit: MobileSuit,
        opponent: MobileSuit,
        kind: str,
        plan: StepPlan,
        *,
        speed: float,
        resume_velocity: np.ndarray,
        weapon_id: str | None = None,
    ) -> None:
        self.unit_resources[str(unit.id)]["step"] = StepMotion(
            kind=kind,
            plan=plan,
            speed=speed,
            remaining=plan.distance,
            destination=unit.position.to_numpy() + plan.direction * plan.distance,
            opponent_id=opponent.id,
            resume_velocity=resume_velocity,
            weapon_id=weapon_id,
        )

    # ------------------------------------------------------------------
    # ステップの移動
    # ------------------------------------------------------------------

    def _is_stepping(self, unit: MobileSuit) -> bool:
        """ステップを予約済みか、実行中かを返す."""
        return self.unit_resources[str(unit.id)].get("step") is not None

    def _finish_step(self, unit: MobileSuit) -> None:
        """着地済みのステップを終える. 踏み込みは斬撃まで続くため、ここでは終えない."""
        step: StepMotion | None = self.unit_resources[str(unit.id)].get("step")
        if step is not None and step.is_finished and not step.is_committed:
            self._end_step(unit)

    def _advance_step(self, unit: MobileSuit, dt: float) -> bool:
        """ステップを `dt` 秒進める.

        別の機体が割り込んだら、その手前で残りを打ち切る。

        Returns:
            動いたら True。ステップが無いか、終わっていれば False。
        """
        resources = self.unit_resources[str(unit.id)]
        step: StepMotion | None = resources.get("step")
        if step is None:
            return False
        if step.is_finished:
            self._end_step(unit)
            return False
        travel = min(step.speed * dt, step.remaining)
        open_distance = self._open_distance(
            unit, step.plan.direction, travel, include_reserved=False
        )
        if open_distance < travel - _DISTANCE_EPS:
            self._end_step(unit, interrupted=True)
            return False

        resources["velocity_vec"] = step.plan.direction * step.speed
        if not step.started:
            step.started = True
            self._log_step(unit, step)
        step.remaining -= travel
        unit.position = Vector3.from_numpy(
            unit.position.to_numpy() + step.plan.direction * travel
        )
        return True

    def _end_step(self, unit: MobileSuit, *, interrupted: bool = False) -> None:
        """ステップを終え、着地した位置と以後の速度をログに残す. 無ければ何もしない."""
        resources = self.unit_resources[str(unit.id)]
        step: StepMotion | None = resources.get("step")
        if step is None:
            return
        resources["step"] = None
        if not step.started:
            return
        resources["velocity_vec"] = step.resume_velocity
        self.logs.append(
            BattleLog(
                timestamp=self.elapsed_time,
                actor_id=unit.id,
                action_type="STEP_END",
                message=f"{self._format_actor_name(unit)}がステップを終えた",  # type: ignore[attr-defined]
                position_snapshot=unit.position,
                velocity_snapshot=Vector3.from_numpy(step.resume_velocity),
                heading=resources.get("body_heading_deg"),
                details={
                    "step": step.kind,
                    "moved_m": round(step.plan.distance - step.remaining, 1),
                    "interrupted": interrupted,
                },
            )
        )

    # ------------------------------------------------------------------
    # ログ
    # ------------------------------------------------------------------

    @staticmethod
    def _step_details(kind: str, plan: StepPlan) -> dict:
        return {
            "step": kind,
            "direction": plan.direction_name,
            "open_ratio": round(plan.open_ratio, 3),
        }

    def _log_step(self, unit: MobileSuit, step: StepMotion) -> None:
        resources = self.unit_resources[str(unit.id)]
        details = self._step_details(step.kind, step.plan)
        details["distance_m"] = round(step.plan.distance, 1)
        details["duration_sec"] = round(step.plan.distance / step.speed, 3)
        if step.kind == STEP_EVADE:
            details.update(en_log_details(resources["current_en"]))
        self.logs.append(
            BattleLog(
                timestamp=self.elapsed_time,
                actor_id=unit.id,
                action_type="STEP",
                target_id=step.opponent_id,
                message=f"{self._format_actor_name(unit)}{_STEP_MESSAGES[step.kind]}",  # type: ignore[attr-defined]
                position_snapshot=unit.position,
                velocity_snapshot=Vector3.from_numpy(resources["velocity_vec"]),
                heading=resources.get("body_heading_deg"),
                details=details,
            )
        )

    def _log_step_blocked(
        self, unit: MobileSuit, opponent: MobileSuit, kind: str, plan: StepPlan
    ) -> None:
        resources = self.unit_resources[str(unit.id)]
        self.logs.append(
            BattleLog(
                timestamp=self.elapsed_time,
                actor_id=unit.id,
                action_type="STEP_BLOCKED",
                target_id=opponent.id,
                message=f"{self._format_actor_name(unit)}{_BLOCKED_MESSAGES[kind]}",  # type: ignore[attr-defined]
                position_snapshot=unit.position,
                velocity_snapshot=Vector3.from_numpy(resources["velocity_vec"]),
                heading=resources.get("body_heading_deg"),
                details=self._step_details(kind, plan),
            )
        )
