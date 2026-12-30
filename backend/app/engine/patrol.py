# backend/app/engine/patrol.py
"""敵を発見していないユニットの行き先を決めるミックスイン."""

import math
import random
import uuid
from collections.abc import Callable

import numpy as np

from app.engine.constants import (
    BOUNDARY_MARGIN,
    LAST_KNOWN_ARRIVAL_RADIUS,
    PATROL_ARRIVAL_RADIUS,
    PATROL_POINT_MAX_TRIES,
)
from app.engine.spatial_grid import UnitSpatialGrid
from app.models.models import MobileSuit, Obstacle


class PatrolMixin:
    """最終既知座標とエリア内の巡回地点を扱うミックスイン."""

    # BattleSimulator が提供するインスタンス属性 (mypy 向け型宣言のみ; 実体は simulation.py)
    map_bounds: tuple[float, float]
    obstacles: list[Obstacle]
    unit_resources: dict
    team_detected_units: dict[str, set[uuid.UUID]]
    _units_by_id: dict[uuid.UUID, MobileSuit]
    _unit_order_index: dict[uuid.UUID, int]
    _homes_on_undetected: bool
    _get_movement_grid: Callable[[], UnitSpatialGrid]

    def _knows_position(self, unit: MobileSuit, enemy: MobileSuit) -> bool:
        """`unit` が `enemy` の今の位置を移動に使えるか."""
        if enemy.team_id == unit.team_id:
            return False
        return self._homes_on_undetected or enemy.id in self.team_detected_units.get(
            unit.team_id or "", set()
        )

    def _nearest_known_enemy(
        self, unit: MobileSuit, pos_unit: np.ndarray
    ) -> MobileSuit | None:
        """位置を知っている敵のうち、最も近い敵を返す.

        `nearest()` は、条件に合う敵が近くにいないと全域のセルを調べて重い。
        そのため、発見済みの敵だけを直接比べる。
        """
        if self._homes_on_undetected:
            return self._get_movement_grid().nearest(
                pos_unit,
                lambda u: u.current_hp > 0 and u.team_id != unit.team_id,
            )
        detected = self.team_detected_units.get(unit.team_id or "", set())
        enemies = [self._units_by_id[enemy_id] for enemy_id in detected]
        return min(
            (enemy for enemy in enemies if enemy.current_hp > 0),
            # 同じ距離の敵を、集合の並び順に左右されずに選ぶ。
            key=lambda e: (
                float(np.linalg.norm(e.position.to_numpy() - pos_unit)),
                self._unit_order_index[e.id],
            ),
            default=None,
        )

    def _search_destination(
        self, unit: MobileSuit, pos_unit: np.ndarray
    ) -> tuple[np.ndarray, bool]:
        """敵を探しに行く座標を返す.

        Returns:
            行き先の座標と、それが見失った敵の最終既知座標か。
        """
        if self._homes_on_undetected:
            nearest = self._nearest_known_enemy(unit, pos_unit)
            if nearest is not None:
                return nearest.position.to_numpy(), False
        last_known = self._nearest_last_known(unit, pos_unit)
        if last_known is not None:
            return last_known, True
        return self._patrol_point(unit, pos_unit), False

    def _nearest_last_known(
        self, unit: MobileSuit, pos_unit: np.ndarray
    ) -> np.ndarray | None:
        """最も近い最終既知座標を返す.

        再発見した敵・撃破された敵・着いたのに見つからない敵・エリア外の座標は忘れる。
        """
        remembered = self.unit_resources[str(unit.id)]["last_known_enemy_position"]
        detected = self.team_detected_units.get(unit.team_id or "", set())
        best: np.ndarray | None = None
        best_distance = math.inf
        for enemy_id, coordinates in list(remembered.items()):
            enemy = self._units_by_id.get(uuid.UUID(enemy_id))
            position = np.array(coordinates)
            distance = self._xz_distance(position, pos_unit)
            if (
                enemy is None
                or enemy.current_hp <= 0
                or enemy.id in detected
                or distance <= LAST_KNOWN_ARRIVAL_RADIUS
                or not self._is_inside_area(position)
            ):
                del remembered[enemy_id]
                continue
            if distance < best_distance:
                best, best_distance = position, distance
        return best

    def _patrol_point(self, unit: MobileSuit, pos_unit: np.ndarray) -> np.ndarray:
        """巡回地点を返す。着いたか、エリアの外になったら選び直す."""
        resources = self.unit_resources[str(unit.id)]
        point: np.ndarray = resources["patrol_point"]
        if self._xz_distance(
            point, pos_unit
        ) <= PATROL_ARRIVAL_RADIUS or not self._is_inside_area(point):
            point = self._pick_patrol_point()
            resources["patrol_point"] = point
        return point

    def _pick_patrol_point(self) -> np.ndarray:
        """エリア内で、障害物に重ならない地点を無作為に選ぶ."""
        low = self.map_bounds[0] + BOUNDARY_MARGIN
        high = self.map_bounds[1] - BOUNDARY_MARGIN
        point = np.zeros(3)
        for _ in range(PATROL_POINT_MAX_TRIES):
            point = np.array(
                [random.uniform(low, high), 0.0, random.uniform(low, high)]
            )
            if all(
                math.hypot(point[0] - o.position.x, point[2] - o.position.z) > o.radius
                for o in self.obstacles
            ):
                break
        return point

    def _is_inside_area(self, position: np.ndarray) -> bool:
        low, high = self.map_bounds
        return bool(low <= position[0] <= high and low <= position[2] <= high)

    @staticmethod
    def _xz_distance(a: np.ndarray, b: np.ndarray) -> float:
        return math.hypot(float(a[0] - b[0]), float(a[2] - b[2]))
