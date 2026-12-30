# backend/app/engine/spawn_layout.py
"""全員が単騎で戦うバトルの初期配置."""

import logging
import math
from dataclasses import dataclass

import numpy as np

from app.engine.constants import (
    CLUSTER_DETECTION_MARGIN,
    CLUSTER_TARGET_SIZE,
    SPAWN_DETECTION_SAFETY_MARGIN,
    SPAWN_LAYOUT_CANDIDATES,
    SPAWN_LAYOUT_EDGE_MARGIN,
    SPAWN_LAYOUT_FILL_FACTOR,
    SPAWN_LAYOUT_MAX_ATTEMPTS,
    SPAWN_POINT_RADIUS,
)
from app.models.models import Obstacle, SpawnLayout

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SpawnPoint:
    """1 機の初期位置と、その機体が属する集団の中心."""

    x: float
    z: float
    group_center: tuple[float, float]


@dataclass(frozen=True)
class _Group:
    """まとめて置く機体の並び."""

    members: list[int]
    """機体の番号。"""
    offsets: np.ndarray
    """集団の中心から見た各機体の位置 (機体数, 2)。"""
    radius: float
    sensor_ranges: np.ndarray


def _build_groups(
    layout: SpawnLayout, sensor_ranges: list[float], order: list[int]
) -> list[_Group]:
    """`order` の順に機体を集団へ分ける。余りは先頭の集団から 1 機ずつ足す."""
    n = len(order)
    size = CLUSTER_TARGET_SIZE if layout == SpawnLayout.CLUSTERED else 1
    count = max(1, n // size)
    groups: list[_Group] = []
    start = 0
    for index in range(count):
        end = start + n // count + (1 if index < n % count else 0)
        members = order[start:end]
        start = end
        ranges = np.array([sensor_ranges[i] for i in members])
        if len(members) == 1:
            groups.append(_Group(members, np.zeros((1, 2)), 0.0, ranges))
            continue
        # 正多角形の辺が、集団内で最も近い 2 機の間隔になる。
        side = float(ranges.max()) + CLUSTER_DETECTION_MARGIN
        radius = side / (2.0 * math.sin(math.pi / len(members)))
        angles = 2.0 * math.pi * np.arange(len(members)) / len(members)
        offsets = radius * np.stack([np.cos(angles), np.sin(angles)], axis=1)
        groups.append(_Group(members, offsets, radius, ranges))
    return groups


def layout_field_size(layout: SpawnLayout, sensor_ranges: list[float]) -> float:
    """集団同士が索敵範囲の外に収まるフィールドの辺長 (m) を見積もる."""
    groups = _build_groups(layout, sensor_ranges, list(range(len(sensor_ranges))))
    radius = max(group.radius for group in groups)
    spacing = 2.0 * radius + max(sensor_ranges) + SPAWN_DETECTION_SAFETY_MARGIN
    columns = math.ceil(math.sqrt(len(groups)))
    return SPAWN_LAYOUT_FILL_FACTOR * spacing * (columns - 1) + 2.0 * (
        SPAWN_LAYOUT_EDGE_MARGIN + radius
    )


def _try_place(
    groups: list[_Group],
    bounds: tuple[float, float],
    obstacles: np.ndarray,
    rng: np.random.Generator,
) -> tuple[list[np.ndarray], list[np.ndarray], float]:
    """集団を 1 つずつ、置いた集団から最も離れた候補へ置く.

    Returns:
        各集団の中心、各集団の機体の座標、索敵範囲に対する余裕の最小値 (m)。
        余裕が負なら、開始時に敵が索敵範囲に入る組がある。
    """
    centers: list[np.ndarray] = []
    positions: list[np.ndarray] = []
    worst = math.inf
    for index, group in enumerate(groups):
        margin = SPAWN_LAYOUT_EDGE_MARGIN + group.radius
        low, high = bounds[0] + margin, bounds[1] - margin
        if low > high:
            low = high = (bounds[0] + bounds[1]) / 2.0
        candidates = rng.uniform(low, high, (SPAWN_LAYOUT_CANDIDATES, 2))
        angles = rng.uniform(0.0, 2.0 * math.pi, SPAWN_LAYOUT_CANDIDATES)
        cos, sin = np.cos(angles), np.sin(angles)
        rotation = np.stack(
            [np.stack([cos, sin], axis=1), np.stack([-sin, cos], axis=1)], axis=1
        )
        members = candidates[:, None, :] + group.offsets @ rotation

        slack = np.full(SPAWN_LAYOUT_CANDIDATES, math.inf)
        if positions:
            distances = np.linalg.norm(
                members[:, :, None, :] - np.concatenate(positions)[None, None], axis=3
            )
            placed_ranges = np.concatenate([g.sensor_ranges for g in groups[:index]])
            needed = np.maximum(group.sensor_ranges[:, None], placed_ranges)
            slack = (distances - needed).min(
                axis=(1, 2)
            ) - SPAWN_DETECTION_SAFETY_MARGIN
        score = slack
        if len(obstacles):
            gaps = np.linalg.norm(
                members[:, :, None, :] - obstacles[None, None, :, :2], axis=3
            )
            clear = (gaps >= obstacles[:, 2] + SPAWN_POINT_RADIUS).all(axis=(1, 2))
            # 空いた候補が無ければ、重なる障害物を呼び出し側が取り除く。
            if clear.any():
                score = np.where(clear, slack, -math.inf)
        best = int(np.argmax(score))
        centers.append(candidates[best])
        positions.append(members[best])
        worst = min(worst, float(slack[best]))
    return centers, positions, worst


def place_units(
    layout: SpawnLayout,
    sensor_ranges: list[float],
    bounds: tuple[float, float],
    obstacles: list[Obstacle],
    rng: np.random.Generator,
) -> list[SpawnPoint]:
    """全機の初期位置を、開始時に互いの索敵範囲へ入らないように決める.

    Args:
        layout: 配置形式
        sensor_ranges: 機体ごとの索敵範囲 (m)
        bounds: マップの下限と上限 (m)。X・Z で共通
        obstacles: 避ける障害物
        rng: 乱数生成器

    Returns:
        `sensor_ranges` と同じ並びの初期位置
    """
    order = [int(i) for i in rng.permutation(len(sensor_ranges))]
    groups = _build_groups(layout, sensor_ranges, order)
    circles = np.array([[o.position.x, o.position.z, o.radius] for o in obstacles])

    best = _try_place(groups, bounds, circles, rng)
    for _ in range(SPAWN_LAYOUT_MAX_ATTEMPTS - 1):
        if best[2] >= 0.0:
            break
        best = max(best, _try_place(groups, bounds, circles, rng), key=lambda r: r[2])
    centers, positions, worst = best
    if worst < 0.0:
        logger.warning(
            "配置形式 %s で、集団の間隔が目標より %.0fm 狭くなりました"
            "（機体数 %d・フィールドの辺長 %.0fm）。",
            layout,
            -worst,
            len(sensor_ranges),
            bounds[1] - bounds[0],
        )

    points: dict[int, SpawnPoint] = {}
    for group, center, members in zip(groups, centers, positions, strict=True):
        for unit_index, (x, z) in zip(group.members, members, strict=True):
            points[unit_index] = SpawnPoint(
                float(x), float(z), (float(center[0]), float(center[1]))
            )
    return [points[i] for i in range(len(sensor_ranges))]
