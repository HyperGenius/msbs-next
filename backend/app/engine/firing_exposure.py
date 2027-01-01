# backend/app/engine/firing_exposure.py
"""発砲による露見（撃った機体の位置が、抽選で相手のチームにばれる）.

露見の期限は `team_exposed_until` に、チームと機体ごとに持つ。
期限がある機体は、`team_detected_units` にも必ず入っている。
"""

import uuid
from dataclasses import dataclass

import numpy as np

from app.engine.battle_utils import is_melee_weapon
from app.engine.constants import (
    DETECTION_SOURCE_FIRING,
    FIRING_EXPOSURE_BASE_CHANCE,
    FIRING_EXPOSURE_DURATION_SEC,
)
from app.models.models import BattleLog, MobileSuit, Weapon

# 0.1 秒ずつ足した経過時間の誤差で、期限切れが 1 ステップ遅れるのを防ぐ。
_TIME_EPSILON_SEC = 1e-6


@dataclass(frozen=True)
class FiringExposureConfig:
    """露見の係数."""

    base_chance: float = FIRING_EXPOSURE_BASE_CHANCE
    """射撃 1 発で露見する確率。0 にすると露見しない。"""
    duration_sec: float = FIRING_EXPOSURE_DURATION_SEC


def exposure_multiplier(unit: MobileSuit) -> float:
    """撃った機体の、露見のしやすさの倍率を返す.

    機体ごとの差（拡張パーツなど）は、この関数だけに足す。
    """
    return 1.0


def exposure_chance(config: FiringExposureConfig, unit: MobileSuit) -> float:
    """`unit` が射撃 1 発で露見する確率（0〜1）を返す."""
    return min(1.0, max(0.0, config.base_chance * exposure_multiplier(unit)))


class FiringExposureMixin:
    """露見の抽選・延長・期限切れのミックスイン."""

    # BattleSimulator が提供するインスタンス属性 (mypy 向け型宣言のみ; 実体は simulation.py)
    firing_exposure: FiringExposureConfig
    team_exposed_until: dict[str, dict[uuid.UUID, float]]
    _exposure_rng: np.random.Generator

    def _roll_firing_exposure(
        self, shooter: MobileSuit, target: MobileSuit, weapon: Weapon
    ) -> None:
        """射撃 1 発ぶんの抽選をする。当たれば、狙われた機体のチームに位置を知らせる."""
        team_id = target.team_id
        if is_melee_weapon(weapon) or team_id is None or team_id == shooter.team_id:
            return
        detected = self.team_detected_units[team_id]  # type: ignore[attr-defined]
        exposed_until = self.team_exposed_until[team_id]
        is_known = shooter.id in detected
        if is_known and shooter.id not in exposed_until:
            return
        if self._exposure_rng.random() >= exposure_chance(
            self.firing_exposure, shooter
        ):
            return

        exposed_until[shooter.id] = (
            self.elapsed_time + self.firing_exposure.duration_sec  # type: ignore[attr-defined]
        )
        if is_known:
            return
        detected.add(shooter.id)
        self.detection_step_map[team_id][shooter.id_str] = self._step_count  # type: ignore[attr-defined]
        self._log_firing_exposure(shooter, target)

    def _expire_firing_exposures(self, alive_units: list[MobileSuit]) -> None:
        """期限が切れた機体を発見済みから外し、今の位置を最終既知座標に残す."""
        for team_id, exposed_until in self.team_exposed_until.items():
            expired = [
                unit_id
                for unit_id, until in exposed_until.items()
                if until <= self.elapsed_time + _TIME_EPSILON_SEC  # type: ignore[attr-defined]
            ]
            if not expired:
                continue
            members = [unit for unit in alive_units if unit.team_id == team_id]
            for unit_id in expired:
                self._lose_contact(team_id, members, self._units_by_id[unit_id])  # type: ignore[attr-defined]

    def _log_firing_exposure(self, shooter: MobileSuit, target: MobileSuit) -> None:
        """露見で見つけたログを出す.

        狙われた機体がこの 1 発で撃破されていれば、生き残った味方が見つけたことにする。
        """
        finder = next(
            (
                unit
                for unit in [target, *self.units]  # type: ignore[attr-defined]
                if unit.team_id == target.team_id and unit.current_hp > 0
            ),
            None,
        )
        if finder is None:
            return
        self.logs.append(  # type: ignore[attr-defined]
            BattleLog(
                timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                actor_id=finder.id,
                action_type="DETECTION",
                target_id=shooter.id,
                message=(
                    f"{self._format_actor_name(finder)}が発砲の閃光から、"  # type: ignore[attr-defined]
                    f"{shooter.name}の位置をつかんだ！"
                ),
                position_snapshot=finder.position,
                details={"source": DETECTION_SOURCE_FIRING},
            )
        )
