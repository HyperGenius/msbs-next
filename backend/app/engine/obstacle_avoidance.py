# backend/app/engine/obstacle_avoidance.py
"""障害物の回り込みとめり込み防止のミックスイン.

障害物は XZ 平面の円として扱う。角度の単位はラジアン。
"""

import math
import random
from typing import NamedTuple

import numpy as np

from app.engine.constants import (
    OBSTACLE_CLEARANCE,
    OBSTACLE_LOOKAHEAD_MIN,
    OBSTACLE_LOOKAHEAD_SEC,
    OBSTACLE_MAX_DETOUR_DEG,
    OBSTACLE_MIN_CLEARANCE,
    OBSTACLE_OUTWARD_ANGLE_DEG,
)
from app.models.models import MobileSuit, Obstacle

# 接線の向きが、丸め誤差でその障害物に当たると判定されないための余裕。
_ANGLE_EPS = 1e-6
# 隙間の真ん中に残す通り道の半幅 (m)。0 だと両側の円が接して通れない。
_GAP_MARGIN = 1.0
_PUSH_OUT_MAX_ITERATIONS = 8


class Circle(NamedTuple):
    """機体から見た障害物の円."""

    obstacle_id: str
    dx: float
    dz: float
    distance: float
    radius: float
    # 余裕を足した半径。機体やターゲットが余裕の内側にいるときは、その位置まで縮める。
    clear_radius: float
    clearance: float


class Detour(NamedTuple):
    """回り込みの向き."""

    angle: float
    rotation: float
    # 曲がる原因になった最初の障害物と、最後にかすめる障害物。
    first: Circle
    last: Circle


class AvoidanceState(NamedTuple):
    """回り込み中の障害物と、選んだ左右（+1 / -1）."""

    obstacle_id: str
    side: int
    # 最後に選んだ向きと、回り込みを始めてから向きが変わった量の合計。
    angle: float
    winding: float = 0.0


def _blocks(circle: Circle, angle: float, reach: float) -> float | None:
    """`angle` へ `reach` 進む間に円へ入るなら、入るまでの距離を返す."""
    ux, uz = math.cos(angle), math.sin(angle)
    along = circle.dx * ux + circle.dz * uz
    if along <= 0.0:
        return None
    across = circle.dx * uz - circle.dz * ux
    half_chord_sq = circle.clear_radius**2 - across**2
    if half_chord_sq <= 0.0:
        return None
    entry = along - math.sqrt(half_chord_sq)
    return entry if entry < reach else None


def _tangent_angle(circle: Circle, side: int) -> float:
    """円の `side` 側をかすめて通る向きを返す.

    余裕の内側にいるときは、深く入っているほど外へ傾ける。
    """
    ratio = min(1.0, circle.clear_radius / max(circle.distance, 1e-6))
    offset = math.asin(ratio)
    gap = circle.distance - circle.radius
    if gap < circle.clearance:
        depth = 1.0 - max(gap, 0.0) / circle.clearance
        offset += math.radians(OBSTACLE_OUTWARD_ANGLE_DEG) * depth
    return math.atan2(circle.dz, circle.dx) + side * (offset + _ANGLE_EPS)


def find_detour(
    circles: list[Circle], angle: float, side: int, reach: float
) -> Detour | None:
    """`angle` から `side` 側へ曲がり、最初に通れる向きを返す.

    曲がった先が別の障害物に当たれば、同じ側へさらに曲がる。
    隙間が狭い障害物の並びは、これで 1 つの塊として回り込む。

    Returns:
        回り込みの向き。曲げる角度が上限を超えれば None。
    """
    rotation = 0.0
    first: Circle | None = None
    nearest: Circle | None = None
    limit = math.radians(OBSTACLE_MAX_DETOUR_DEG)
    while rotation <= limit:
        current = angle + side * rotation
        hits = [
            (entry, circle)
            for circle in circles
            if (entry := _blocks(circle, current, reach)) is not None
        ]
        if not hits:
            if first is None or nearest is None:
                return None
            return Detour(current, rotation, first, nearest)
        _, nearest = min(hits, key=lambda hit: hit[0])
        first = first or nearest
        turn = side * (_tangent_angle(nearest, side) - current) % (2.0 * math.pi)
        rotation += max(turn, _ANGLE_EPS)
    return None


def passing_clearances(obstacles: list[Obstacle]) -> list[float]:
    """障害物ごとに、縁から空けて通る距離を返す.

    隣との隙間が狭ければ、隙間の真ん中を通れる距離まで縮める。
    縮めても通れない隙間は、ふさがっているものとして無視する。
    """
    clearances = [OBSTACLE_CLEARANCE] * len(obstacles)
    for i, a in enumerate(obstacles):
        for j in range(i):
            b = obstacles[j]
            gap = (
                math.hypot(a.position.x - b.position.x, a.position.z - b.position.z)
                - a.radius
                - b.radius
            )
            half = gap / 2.0 - _GAP_MARGIN
            if half >= OBSTACLE_MIN_CLEARANCE:
                clearances[i] = min(clearances[i], half)
                clearances[j] = min(clearances[j], half)
    return clearances


class ObstacleAvoidanceMixin:
    """障害物の回り込みとめり込み防止のミックスイン."""

    # BattleSimulator が提供するインスタンス属性 (mypy 向け型宣言のみ; 実体は simulation.py)
    obstacles: list[Obstacle]
    map_bounds: tuple[float, float]
    unit_resources: dict
    _clearance_cache: tuple[list[Obstacle], list[float]] | None = None

    def _obstacle_clearances(self) -> list[float]:
        """`self.obstacles` と同じ並びで、空けて通る距離を返す."""
        if self._clearance_cache is None or self._clearance_cache[0] is not (
            self.obstacles
        ):
            self._clearance_cache = (self.obstacles, passing_clearances(self.obstacles))
        return self._clearance_cache[1]

    def _steer_around_obstacles(
        self, unit: MobileSuit, direction: np.ndarray, target: MobileSuit | None
    ) -> np.ndarray:
        """進みたい向きの先に障害物があれば、左右どちらかへ曲げた向きを返す.

        選んだ左右は、その障害物を抜けるまで変えない。
        余裕を取って通れる側が無ければ、余裕を縮めて探し直す。
        """
        if not self.obstacles:
            return direction
        resources = self.unit_resources[str(unit.id)]
        angle = math.atan2(float(direction[2]), float(direction[0]))
        reach = self._obstacle_lookahead(unit, resources)

        state: AvoidanceState | None = resources.get("obstacle_avoidance")
        clearances = self._obstacle_clearances()
        circles = self._nearby_circles(unit, target, clearances, reach)
        if state is not None and self._has_passed(circles, state, angle):
            state = None
        for narrow in (False, True):
            if narrow:
                clearances = [OBSTACLE_MIN_CLEARANCE] * len(clearances)
                circles = self._nearby_circles(unit, target, clearances, reach)
            if all(_blocks(circle, angle, reach) is None for circle in circles):
                resources["obstacle_avoidance"] = state
                return direction
            choice = self._choose_detour(unit, circles, angle, reach, state)
            if choice is not None:
                side, detour = choice
                resources["obstacle_avoidance"] = self._advance_state(
                    state, detour, side
                )
                return np.array([math.cos(detour.angle), 0.0, math.sin(detour.angle)])
        resources["obstacle_avoidance"] = None
        return direction

    @staticmethod
    def _advance_state(
        state: AvoidanceState | None, detour: Detour, side: int
    ) -> AvoidanceState:
        """回り込みの状態を進める. 半周しても抜けられなければ、左右を選び直す.

        敵と同じ障害物を同じ向きに回ると、反対側にいるまま追いかけ合う。
        両機が同時に逆へ回ると同じ形に戻るため、左右は乱数で決める。
        """
        obstacle_id = detour.first.obstacle_id
        if state is None or state.side != side:
            return AvoidanceState(obstacle_id, side, detour.angle)
        turned = math.remainder(detour.angle - state.angle, 2.0 * math.pi)
        winding = state.winding + turned
        if abs(winding) > math.pi:
            return AvoidanceState(obstacle_id, random.choice((1, -1)), detour.angle)
        return AvoidanceState(obstacle_id, side, detour.angle, winding)

    def _obstacle_lookahead(self, unit: MobileSuit, resources: dict) -> float:
        """曲がり始める距離を、速度と旋回半径から求める."""
        speed = float(np.linalg.norm(resources["velocity_vec"]))
        turn_rate = math.radians(max(unit.max_turn_rate * unit.turning_bonus, 1.0))
        return (
            OBSTACLE_LOOKAHEAD_MIN + speed * OBSTACLE_LOOKAHEAD_SEC + speed / turn_rate
        )

    def _nearby_circles(
        self,
        unit: MobileSuit,
        target: MobileSuit | None,
        clearances: list[float],
        reach: float,
    ) -> list[Circle]:
        """`reach` 進む間に当たりうる障害物を返す."""
        x, z = unit.position.x, unit.position.z
        circles = []
        for obs, clearance in zip(self.obstacles, clearances, strict=True):
            dx, dz = obs.position.x - x, obs.position.z - z
            distance = math.hypot(dx, dz)
            if distance > obs.radius + clearance + reach:
                continue
            clear_radius = min(obs.radius + clearance, distance)
            if target is not None:
                # 縁のそばにいるターゲットへ近づけるようにする。
                to_target = math.hypot(
                    target.position.x - obs.position.x,
                    target.position.z - obs.position.z,
                )
                clear_radius = min(clear_radius, to_target)
            circles.append(
                Circle(
                    obs.obstacle_id,
                    dx,
                    dz,
                    distance,
                    obs.radius,
                    max(clear_radius, min(obs.radius, distance)),
                    clearance,
                )
            )
        return circles

    @staticmethod
    def _has_passed(circles: list[Circle], state: AvoidanceState, angle: float) -> bool:
        """回り込み中の障害物が、進みたい向きの先からなくなったかを返す."""
        return all(
            _blocks(circle, angle, math.inf) is None
            for circle in circles
            if circle.obstacle_id == state.obstacle_id
        )

    def _choose_detour(
        self,
        unit: MobileSuit,
        circles: list[Circle],
        angle: float,
        reach: float,
        state: AvoidanceState | None,
    ) -> tuple[int, Detour] | None:
        """回り込む左右と向きを選ぶ. 通れる側が無ければ None.

        回り込み中は同じ側を続ける。新しく選ぶときは、曲げる角度が小さい側にする。
        """
        options = {}
        for side in (1, -1):
            detour = find_detour(circles, angle, side, reach)
            if detour is not None and self._stays_in_map(
                unit, detour, angle, side, reach
            ):
                options[side] = detour
        if not options:
            return None
        if state is not None and state.side in options:
            return state.side, options[state.side]
        side = min(options, key=lambda s: options[s].rotation)
        return side, options[side]

    def _stays_in_map(
        self,
        unit: MobileSuit,
        detour: Detour,
        angle: float,
        side: int,
        reach: float,
    ) -> bool:
        """回り込んでも、マップの境界の外へ出ないかを返す.

        曲がった先に加えて、障害物の真横を通る位置も調べる。
        境界との隙間が無い側へ曲がり始めてから、引き返さないようにするため。
        """
        abeam = angle + side * math.pi / 2.0
        offset = detour.last.radius + OBSTACLE_MIN_CLEARANCE
        moves = (
            (math.cos(detour.angle) * reach, math.sin(detour.angle) * reach),
            (
                detour.last.dx + math.cos(abeam) * offset,
                detour.last.dz + math.sin(abeam) * offset,
            ),
        )
        map_min, map_max = self.map_bounds
        # すでに外にいるときは、それ以上離れない向きを通す。
        return all(
            min(map_min, start) <= start + step <= max(map_max, start)
            for move in moves
            for start, step in zip(
                (unit.position.x, unit.position.z), move, strict=True
            )
        )

    def _keep_out_of_obstacles(
        self, pos_from: np.ndarray, pos_to: np.ndarray
    ) -> tuple[np.ndarray, np.ndarray | None]:
        """障害物の内側に入った移動先を、縁の外へ戻す.

        重なった障害物の間に挟まって外へ出せないときは、移動前の位置に戻す。

        Returns:
            (補正した位置, 最後に触れた縁の外向きの単位ベクトル)。
            内側に入っていなければ、ベクトルは None。
        """
        pos = pos_to
        normal: np.ndarray | None = None
        for _ in range(_PUSH_OUT_MAX_ITERATIONS):
            hit = self._containing_obstacle(pos)
            if hit is None:
                return pos, normal
            center = hit.position.to_numpy()
            away = pos - center
            away[1] = 0.0
            dist = float(np.linalg.norm(away))
            normal = away / dist if dist > 1e-6 else np.array([1.0, 0.0, 0.0])
            edge = center + normal * (hit.radius + 1e-3)
            pos = np.array([edge[0], pos[1], edge[2]])
        if self._containing_obstacle(pos_from) is None:
            pos = pos_from.copy()
        return pos, normal

    def _containing_obstacle(self, pos: np.ndarray) -> Obstacle | None:
        """`pos` を内側に含む障害物を返す."""
        x, z = float(pos[0]), float(pos[2])
        for obs in self.obstacles:
            if math.hypot(x - obs.position.x, z - obs.position.z) < obs.radius:
                return obs
        return None
