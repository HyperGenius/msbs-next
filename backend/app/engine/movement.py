# backend/app/engine/movement.py
"""移動・慣性・ポテンシャルフィールド処理のミックスイン."""

import math
import random
from typing import NamedTuple

import numpy as np

from app.engine.battle_utils import en_log_details, is_melee_weapon
from app.engine.calculator import PilotStats
from app.engine.combat import has_los
from app.engine.constants import (
    ALLY_REPULSION_RADIUS,
    ATTACK_TARGET_ATTRACTION_COEFF,
    BOUNDARY_MARGIN,
    CLOSEST_ENEMY_ATTRACTION_COEFF,
    DASH_TARGET_ATTRACTION_COEFF,
    DEFAULT_BOOST_COOLDOWN,
    DEFAULT_BOOST_EN_COST,
    DEFAULT_BOOST_MAX_DURATION,
    DEFAULT_BOOST_SPEED_MULTIPLIER,
    DISENGAGE_LATERAL_ANGLE_DEG,
    DISENGAGE_REENTRY_FLANK_COEFF,
    DISENGAGE_REENTRY_FLANK_OFFSET,
    DISENGAGE_REPULSION_COEFF,
    EN_DEPLETED_REASON_CODE,
    ENEMY_MIN_SEPARATION,
    ENEMY_SEPARATION_COEFF,
    ENGAGEMENT_BAND_FORCE_RATIO,
    ENGAGEMENT_RANGE_STRATEGY_MULTIPLIERS,
    ENGAGEMENT_RANGE_TOLERANCE_RATIO,
    FLANKING_ACTIVATION_PROBS,
    FLANKING_ATTRACTION_WEIGHT,
    FLANKING_ENERGY_COST_RATE,
    FLANKING_OFFSET_DISTANCE,
    HIGH_THREAT_THRESHOLD,
    MELEE_BOOST_ARRIVAL_RANGE,
    MELEE_ENGAGEMENT_RANGE_MIN,
    MELEE_LUNGE_REACH,
    MOVE_LOG_MIN_DIST,
    RETREAT_ATTRACTION_COEFF,
    SPECIAL_ENVIRONMENT_EFFECTS,
    STRAFE_ATTRACTION_COEFF,
    STRAFE_MIN_RANGE_RATIO,
    TERRAIN_ADAPTABILITY_MODIFIERS,
    THREAT_ENEMY_REPULSION_COEFF,
    THREAT_REPULSION_CUTOFF_RADIUS,
    THREAT_REPULSION_DECAY_SCALE,
)
from app.engine.engagement_style import disengage_turn_multiplier, tactics_range
from app.engine.facing import (
    facing_speed_modifier,
    is_backpedaling,
    is_unit_backpedaling,
)
from app.engine.melee_clash import advance_knockback
from app.engine.obstacle_avoidance import ObstacleAvoidanceMixin
from app.engine.spatial_grid import UnitSpatialGrid
from app.models.models import BattleLog, MobileSuit, RetreatPoint, Vector3, Weapon


class EngagementRange(NamedTuple):
    """目標交戦距離（間合い）と許容幅."""

    distance: float
    tolerance: float

    @property
    def far(self) -> float:
        """許容幅の外側の端 (m)."""
        return self.distance + self.tolerance


class MovementMixin(ObstacleAvoidanceMixin):
    """移動・慣性・ポテンシャルフィールド処理のミックスイン."""

    # BattleSimulator が提供するインスタンス属性 (mypy 向け型宣言のみ; 実体は simulation.py)
    units: list[MobileSuit]
    _movement_grid: UnitSpatialGrid | None
    _threat_repulsion_grid: UnitSpatialGrid | None
    environment: str
    default_terrain_grade: str

    def _get_movement_grid(self) -> UnitSpatialGrid:
        """ポテンシャルフィールド計算用のグリッドを取得する（1ステップに1回だけ構築. Issue #450）.

        `_ally_repulsion()` / `_closest_enemy_attraction()` は行動ユニットごとに
        呼ばれるため、グリッド自体は最初の呼び出し時に一度だけ構築してキャッシュし、
        以降の同一ステップ内の呼び出しでは使い回す。キャッシュは `step()` の冒頭
        （`app/engine/simulation.py`）で毎ステップ確実に破棄されるため、次のステップでは
        その時点の最新位置で再構築される。

        セルサイズは `ALLY_REPULSION_RADIUS` を使う（`_ally_repulsion()` の固定半径
        カットオフに対して3x3x3近傍走査が漏れなく候補を捕捉できる最小サイズ）。
        `_closest_enemy_attraction()` 側は `UnitSpatialGrid.nearest()` の環状探索を
        使うため、セルサイズがこれより大きくても正しさには影響しない
        （探索対象は近傍セルに限定されず自動的に拡張される）。
        """
        if self._movement_grid is None:
            alive_units = [u for u in self.units if u.current_hp > 0]  # type: ignore[attr-defined]
            self._movement_grid = UnitSpatialGrid(alive_units, ALLY_REPULSION_RADIUS)
        return self._movement_grid

    def _get_threat_repulsion_grid(self) -> UnitSpatialGrid:
        """高脅威敵斥力計算用のグリッドを取得する（1ステップに1回だけ構築. Issue #453）.

        セルサイズは早期打ち切り半径 `THREAT_REPULSION_CUTOFF_RADIUS` ではなく
        `THREAT_REPULSION_DECAY_SCALE`（既定300m）を使う。カットオフ半径を
        セルサイズにすると、フィールドがわずか数セルに収まってしまい
        `neighbors()`（3x3x3固定走査）が実質的に全ユニットを返す退化が起きる
        （PR #456 の Copilot レビューで指摘）。本グリッドは `neighbors()` では
        なく `radius_neighbors()`（殻走査による可変半径探索）で使うため、
        セルサイズを小さく保ったまま任意の半径まで絞り込みができる。
        `_get_movement_grid()`（セルサイズ=`ALLY_REPULSION_RADIUS`=150m）とは
        セルサイズの前提が異なるため共有せず別グリッドとして保持する
        （`_get_movement_grid()` と同様、`step()` の冒頭で毎ステップ破棄される）。
        """
        if self._threat_repulsion_grid is None:
            alive_units = [u for u in self.units if u.current_hp > 0]  # type: ignore[attr-defined]
            self._threat_repulsion_grid = UnitSpatialGrid(
                alive_units, THREAT_REPULSION_DECAY_SCALE
            )
        return self._threat_repulsion_grid

    def _threat_enemy_repulsion(
        self,
        unit: MobileSuit,
        pos_unit: np.ndarray,
        weapon_range: float,
    ) -> np.ndarray:
        """高脅威敵（自機射程外）への斥力ベクトルを返す（距離減衰付き. Issue #453）.

        Issue #450 時点の実装は `(-vec_to_enemy) / max(dist, 1.0)` であり、
        `vec_to_enemy` の大きさが `dist` に等しいため `dist >= 1.0` の範囲では
        距離によらずほぼ一定の大きさ（正規化ベクトル）になる、実質的に
        距離減衰のない設計だった。本Issueでは
        `THREAT_REPULSION_DECAY_SCALE`（既定300m、典型的な武器射程の下限帯）
        以内は従来どおり一定の斥力を維持し、それより遠いと 1/dist^2 で減衰する
        よう変更した上で、`UnitSpatialGrid.radius_neighbors()`（早期打ち切り半径
        `THREAT_REPULSION_CUTOFF_RADIUS` 以内を殻走査で絞り込む）を使い候補を
        絞り込む。2乗減衰にしている理由・カットオフ半径の根拠は
        `constants.py` 参照（1乗減衰だと打ち切り半径がフィールドサイズと
        同スケールになり、グリッドによる絞り込みが実質的に効かなくなるため）。
        """
        force = np.zeros(3)
        grid = self._get_threat_repulsion_grid()  # type: ignore[attr-defined]
        for enemy in grid.radius_neighbors(pos_unit, THREAT_REPULSION_CUTOFF_RADIUS):
            if enemy.current_hp <= 0 or enemy.team_id == unit.team_id:
                continue
            vec_to_enemy = enemy.position.to_numpy() - pos_unit
            dist = float(np.linalg.norm(vec_to_enemy))
            if dist > THREAT_REPULSION_CUTOFF_RADIUS:
                continue
            threat_score = self._calculate_attack_power(enemy) / max(  # type: ignore[attr-defined]
                1.0, float(unit.max_hp)
            )
            if threat_score > HIGH_THREAT_THRESHOLD and dist > weapon_range:
                decay = (
                    THREAT_REPULSION_DECAY_SCALE
                    / max(dist, THREAT_REPULSION_DECAY_SCALE)
                ) ** 2
                force += (
                    THREAT_ENEMY_REPULSION_COEFF
                    * decay
                    * (-vec_to_enemy)
                    / max(dist, 1.0)
                )
        return force

    def _ally_repulsion(self, unit: MobileSuit, pos_unit: np.ndarray) -> np.ndarray:
        """味方ユニットへの弱い斥力ベクトルを返す（密集防止）.

        `ALLY_REPULSION_RADIUS` 固定のカットオフ半径を持つため、`UnitSpatialGrid`
        （セルサイズ = `ALLY_REPULSION_RADIUS`）の3x3x3近傍走査だけで、半径内に
        いる可能性のある味方を漏れなく捕捉できる（Issue #450）。
        """
        force = np.zeros(3)
        grid = self._get_movement_grid()  # type: ignore[attr-defined]
        for ally in grid.neighbors(pos_unit):
            if (
                ally.current_hp <= 0
                or ally.team_id != unit.team_id
                or ally.id == unit.id
            ):
                continue
            vec_to_ally = ally.position.to_numpy() - pos_unit
            dist = float(np.linalg.norm(vec_to_ally))
            if 0 < dist <= ALLY_REPULSION_RADIUS:
                force += 0.8 * (-vec_to_ally) / max(dist, 1.0)
        return force

    def _boundary_repulsion(self, pos_unit: np.ndarray) -> np.ndarray:
        """マップ境界への斥力ベクトルを返す."""
        force = np.zeros(3)
        map_min, map_max = self.map_bounds  # type: ignore[attr-defined]
        axes = [(0, np.array([1.0, 0.0, 0.0])), (2, np.array([0.0, 0.0, 1.0]))]
        for axis, direction in axes:
            dist_min = pos_unit[axis] - map_min
            if dist_min < BOUNDARY_MARGIN:
                force += 3.0 * direction / max(dist_min, 1.0)
            dist_max = map_max - pos_unit[axis]
            if dist_max < BOUNDARY_MARGIN:
                force += 3.0 * (-direction) / max(dist_max, 1.0)
        return force

    def _engagement_range(
        self, unit: MobileSuit, weapon: Weapon | None
    ) -> EngagementRange | None:
        """武器と戦略モードと `tactics.range` から目標交戦距離を求める.

        許容幅の外側の端が武器の射程を超えないよう、目標距離を抑える。
        FLEE の射撃武器は、戦略モードの倍率によらず、その上限を目標にする。

        Returns:
            目標交戦距離。武器が無い・弾切れや EN 不足で使えない場合は None。
            再使用待ちだけで使えない武器は、間合いの基準として扱う。
        """
        if weapon is None:
            return None
        if (
            not self._is_weapon_usable(unit, weapon)  # type: ignore[attr-defined]
            and self._cooldown_only_remaining_sec(unit, weapon) is None  # type: ignore[attr-defined]
        ):
            return None

        multiplier = ENGAGEMENT_RANGE_STRATEGY_MULTIPLIERS.get(
            self._resolve_strategy_mode(unit),  # type: ignore[attr-defined]
            1.0,
        )
        range_limit = float(weapon.range) / (1.0 + ENGAGEMENT_RANGE_TOLERANCE_RATIO)
        distance = min(float(weapon.optimal_range) * multiplier, range_limit)
        if getattr(weapon, "is_melee", False):
            distance = max(distance, MELEE_ENGAGEMENT_RANGE_MIN)
        elif tactics_range(unit) == "FLEE":
            distance = range_limit
        return EngagementRange(distance, distance * ENGAGEMENT_RANGE_TOLERANCE_RATIO)

    @staticmethod
    def _engagement_spring(
        pos_unit: np.ndarray,
        pos_target: np.ndarray,
        engagement: EngagementRange,
        coeff: float,
    ) -> np.ndarray:
        """目標交戦距離を中心とした「ばね」の力を返す.

        遠いと引き寄せ、近いと押し戻す。許容幅の中では、端で
        `coeff * ENGAGEMENT_BAND_FORCE_RATIO` になるよう距離の差に比例させる。
        許容幅の外では許容幅 1 つ分の距離で `coeff` まで強め、以降は一定にする。
        """
        vec = pos_target - pos_unit
        dist = float(np.linalg.norm(vec))
        if dist < 1e-6 or engagement.tolerance <= 0.0:
            return np.zeros(3)
        # 許容幅を 1 とした目標距離からのずれ。正なら遠い。
        offset = (dist - engagement.distance) / engagement.tolerance
        if abs(offset) <= 1.0:
            ratio = ENGAGEMENT_BAND_FORCE_RATIO * offset
        else:
            ratio = math.copysign(
                min(
                    1.0,
                    ENGAGEMENT_BAND_FORCE_RATIO
                    + (1.0 - ENGAGEMENT_BAND_FORCE_RATIO) * (abs(offset) - 1.0),
                ),
                offset,
            )
        return coeff * ratio * vec / dist

    def _engagement_force(
        self,
        pos_unit: np.ndarray,
        pos_target: np.ndarray,
        engagement: EngagementRange,
        coeff: float,
    ) -> np.ndarray:
        """間合いのばねの力を、マップ境界の手前で後退しないよう補正して返す.

        `_boundary_repulsion()` は境界の数 m 手前でしか押し返さない。
        そのため後退の力を残すと、境界の外へ押し出される。
        `BOUNDARY_MARGIN` 以内では、境界へ向かう成分を消して壁沿いに動かす。
        """
        force = self._engagement_spring(pos_unit, pos_target, engagement, coeff)
        if float(np.dot(force, pos_target - pos_unit)) >= 0.0:
            return force
        return self._suppress_boundary_approach(pos_unit, force)

    def _suppress_boundary_approach(
        self, pos_unit: np.ndarray, force: np.ndarray
    ) -> np.ndarray:
        """`BOUNDARY_MARGIN` 以内で、境界へ向かう力の成分を消して返す.

        敵から離れる力に使う。`_boundary_repulsion()` だけでは境界の外へ押し出される。
        """
        force = force.copy()
        map_min, map_max = self.map_bounds  # type: ignore[attr-defined]
        for axis in (0, 2):
            if pos_unit[axis] - map_min < BOUNDARY_MARGIN and force[axis] < 0.0:
                force[axis] = 0.0
            if map_max - pos_unit[axis] < BOUNDARY_MARGIN and force[axis] > 0.0:
                force[axis] = 0.0
        return force

    def _attack_target_attraction(
        self,
        unit: MobileSuit,
        pos_unit: np.ndarray,
        target: MobileSuit | None = None,
        engagement: EngagementRange | None = None,
    ) -> np.ndarray:
        """攻撃ターゲットへの力を返す（ATTACK行動時）.

        目標交戦距離があり射線が通るときは、ばねの力にする。
        それ以外はターゲットへ一定の力で引き寄せる。
        射線が遮られたまま間合いを保つと、撃てないまま止まるため。
        """
        if target is None:
            return np.zeros(3)
        pos_target = target.position.to_numpy()
        if engagement is not None and has_los(pos_unit, pos_target, self.obstacles):  # type: ignore[attr-defined]
            return self._engagement_force(
                pos_unit, pos_target, engagement, ATTACK_TARGET_ATTRACTION_COEFF
            )
        vec = pos_target - pos_unit
        dist = float(np.linalg.norm(vec))
        if dist <= 0:
            return np.zeros(3)
        return ATTACK_TARGET_ATTRACTION_COEFF * vec / dist

    @staticmethod
    def _dash_target_attraction(
        pos_unit: np.ndarray, target: MobileSuit | None
    ) -> np.ndarray:
        """突入するターゲットへの引力を返す（BOOST_DASH・ENGAGE_MELEE 行動時）.

        間合いのばねは使わない。射撃の間合いで押し戻されると、突入できないため。
        """
        if target is None:
            return np.zeros(3)
        vec = target.position.to_numpy() - pos_unit
        dist = float(np.linalg.norm(vec))
        if dist <= 0:
            return np.zeros(3)
        return DASH_TARGET_ATTRACTION_COEFF * vec / dist

    def _closest_enemy_attraction(
        self,
        unit: MobileSuit,
        pos_unit: np.ndarray,
        weapon: Weapon | None = None,
        engagement: EngagementRange | None = None,
    ) -> np.ndarray:
        """最近敵への引力ベクトルを返す（MOVE行動時）.

        `UnitSpatialGrid.nearest()` の環状探索を使い、近傍セルに候補がいない場合は
        探索範囲を自動的に拡張することで、単純な近傍セル限定探索とは異なり常に
        真のグローバル最近敵を選択する（Issue #450）。
        索敵済みの最近敵が `weapon` の射程内にいて射線が通るときは、
        目標交戦距離のばねにする。
        """
        grid = self._get_movement_grid()  # type: ignore[attr-defined]
        closest_enemy = grid.nearest(
            pos_unit,
            lambda u: u.current_hp > 0 and u.team_id != unit.team_id,
        )
        if closest_enemy is None:
            return np.zeros(3)
        pos_enemy = closest_enemy.position.to_numpy()
        vec = pos_enemy - pos_unit
        dist = float(np.linalg.norm(vec))
        if dist <= 0:
            return np.zeros(3)
        if (
            engagement is not None
            and weapon is not None
            and dist <= float(weapon.range)
            and closest_enemy.id in self.team_detected_units.get(unit.team_id, set())  # type: ignore[attr-defined]
            and has_los(pos_unit, pos_enemy, self.obstacles)  # type: ignore[attr-defined]
        ):
            return self._engagement_force(
                pos_unit, pos_enemy, engagement, CLOSEST_ENEMY_ATTRACTION_COEFF
            )
        return CLOSEST_ENEMY_ATTRACTION_COEFF * vec / dist

    def _enemy_separation_repulsion(
        self, unit: MobileSuit, pos_unit: np.ndarray
    ) -> np.ndarray:
        """`ENEMY_MIN_SEPARATION` より近い敵からの斥力ベクトルを返す.

        距離 0 で `ENEMY_SEPARATION_COEFF`、最小間隔で 0 になるよう線形に弱める。
        """
        force = np.zeros(3)
        grid = self._get_movement_grid()  # type: ignore[attr-defined]
        for enemy in grid.neighbors(pos_unit):
            if enemy.current_hp <= 0 or enemy.team_id == unit.team_id:
                continue
            vec_away = pos_unit - enemy.position.to_numpy()
            vec_away[1] = 0.0
            dist = float(np.linalg.norm(vec_away))
            if dist >= ENEMY_MIN_SEPARATION:
                continue
            if dist < 1e-6:
                # 完全に重なったときは ID の大小で逆向きに分ける。
                sign = 1.0 if str(unit.id) < str(enemy.id) else -1.0
                direction = np.array([sign, 0.0, 0.0])
            else:
                direction = vec_away / dist
            force += (
                ENEMY_SEPARATION_COEFF * (1.0 - dist / ENEMY_MIN_SEPARATION) * direction
            )
        return force

    def _retreat_points_attraction(
        self, pos_unit: np.ndarray, retreat_points: list[RetreatPoint]
    ) -> np.ndarray:
        """撤退ポイントへの強引力ベクトルを返す（RETREAT行動時）."""
        force = np.zeros(3)
        for rp in retreat_points:
            rp_pos = rp.position.to_numpy()
            vec = rp_pos - pos_unit
            dist = float(np.linalg.norm(vec))
            if dist > 0:
                force += RETREAT_ATTRACTION_COEFF * vec / dist
        return force

    def _flanking_attraction(
        self,
        unit: MobileSuit,
        target: MobileSuit,
        dt: float,
    ) -> np.ndarray:
        """フランキング引力ベクトルを計算し EN を消費する (Phase E-3.5).

        スキルレベルに応じた確率でターゲット後方への引力ベクトルを返す。
        EN 不足時はゼロベクトルを返してフォールバックする。

        Args:
            unit: 移動するユニット
            target: 攻撃対象ユニット
            dt: 時間ステップ幅 (s)

        Returns:
            3D 引力ベクトル（未正規化）。未発動または EN 不足時はゼロベクトル。
        """
        unit_id = str(unit.id)
        resources = self.unit_resources[unit_id]  # type: ignore[attr-defined]

        skill_level = resources.get("flanking_skill_level", 0)
        prob = FLANKING_ACTIVATION_PROBS.get(skill_level, 0.0)
        if prob <= 0.0 or random.random() > prob:
            return np.zeros(3)

        boost_en_cost = getattr(unit, "boost_en_cost", DEFAULT_BOOST_EN_COST)
        flanking_en_cost = FLANKING_ENERGY_COST_RATE * boost_en_cost * dt
        if resources.get("current_en", 0.0) < flanking_en_cost:
            return np.zeros(3)
        resources["current_en"] -= flanking_en_cost

        # ターゲット後方 = body_heading + 180°
        target_heading_deg = self.unit_resources[str(target.id)].get(  # type: ignore[attr-defined]
            "body_heading_deg", 0.0
        )
        rear_rad = math.radians(target_heading_deg + 180.0)
        rear_dir = np.array([math.cos(rear_rad), 0.0, math.sin(rear_rad)])
        rear_point = target.position.to_numpy() + rear_dir * FLANKING_OFFSET_DISTANCE

        vec = rear_point - unit.position.to_numpy()
        dist = float(np.linalg.norm(vec))
        if dist < 1e-6:
            return np.zeros(3)
        return FLANKING_ATTRACTION_WEIGHT * vec / dist

    def _get_reference_weapon(
        self, unit: MobileSuit, target: MobileSuit | None
    ) -> Weapon | None:
        """移動AIが基準とする武器を決定する (Issue #393).

        `_select_weapon_fuzzy` が実際に選択する武器を移動判断の基準とすることで、
        複数武器編成時の先頭武器決め打ちを解消する。ターゲットがいない場合は
        使用可能な武器のうち最大射程のものを基準とし、使用可能な武器が
        一つもない場合のみ `get_active_weapon()`（`active_weapon_index`
        依存・デフォルト 0 の先頭武器固定）にフォールバックする。

        Args:
            unit: 移動するユニット
            target: 攻撃対象ユニット（None の場合はファジィ推論をスキップ）

        Returns:
            基準武器。武器が一つも装備されていない場合は None。
        """
        if target is not None:
            selected = self._select_weapon_fuzzy(unit, target)  # type: ignore[attr-defined]
            if selected is not None:
                return self._preferred_reference_weapon(unit, selected)

        usable_weapons = [
            w
            for w in unit.weapons
            if self._is_weapon_usable(unit, w)  # type: ignore[attr-defined]
        ]
        if usable_weapons:
            return max(usable_weapons, key=lambda w: w.range)

        # 使用可能な武器が無い場合（全弾切れ等）は従来通り先頭武器にフォールバック
        return unit.get_active_weapon()

    def _preferred_reference_weapon(self, unit: MobileSuit, selected: Weapon) -> Weapon:
        """間合いの基準武器を、射撃優先と `tactics.range` に合わせて選び直す.

        射撃優先中・RANGED・FLEE は射撃武器、MELEE は格闘武器を基準にする。
        再使用待ちの武器も候補に含める。撃つたびに基準が入れ替わり、間合いが揺れるため。
        合う武器が無ければ `selected` を使う。
        """
        setting = tactics_range(unit)
        if self._prefers_ranged(str(unit.id)) or setting in ("RANGED", "FLEE"):  # type: ignore[attr-defined]
            wants_melee = False
        elif setting == "MELEE":
            wants_melee = True
        else:
            return selected
        if is_melee_weapon(selected) == wants_melee:
            return selected
        candidates = [
            w
            for w in unit.weapons
            if is_melee_weapon(w) == wants_melee
            and (
                self._is_weapon_usable(unit, w)  # type: ignore[attr-defined]
                or self._cooldown_only_remaining_sec(unit, w) is not None  # type: ignore[attr-defined]
            )
        ]
        if not candidates:
            return selected
        return max(candidates, key=lambda w: w.range)

    def _strafe_attraction(
        self,
        unit: MobileSuit,
        target: MobileSuit,
        weapon: Weapon | None,
    ) -> np.ndarray:
        """攻撃中の軌道旋回（ストレイフ）引力ベクトルを計算する (Issue #366).

        ターゲットを中心とした接線方向への引力を返す。
        ユニット ID の決定論的ハッシュで旋回方向を固定し、各機が一定方向に周回する。
        格闘武器使用中・有効射程の STRAFE_MIN_RANGE_RATIO 外ではゼロベクトルを返す。

        Args:
            unit: 移動するユニット
            target: 攻撃対象ユニット
            weapon: 移動判断の基準武器 (Issue #393: `_get_reference_weapon` の結果)

        Returns:
            3D 接線方向引力ベクトル（未正規化）。未発動時はゼロベクトル。
        """
        # 格闘武器は体当たりのためストレイフ不要
        if weapon is None or getattr(weapon, "is_melee", False):
            return np.zeros(3)

        pos_unit = unit.position.to_numpy()
        pos_target = target.position.to_numpy()

        radial_vec = pos_unit - pos_target  # ターゲットからユニットへの方向
        radial_vec[1] = 0.0  # XZ 平面に固定
        dist = float(np.linalg.norm(radial_vec))
        if dist < 1e-6:
            return np.zeros(3)

        # 有効射程の STRAFE_MIN_RANGE_RATIO 以内のときのみ発動
        if dist > float(weapon.range) * STRAFE_MIN_RANGE_RATIO:
            return np.zeros(3)

        # 上向きベクトルとのクロス積で接線方向（XZ 平面の垂直方向）を計算
        up = np.array([0.0, 1.0, 0.0])
        tangent = np.cross(up, radial_vec / dist)  # 正規化済みの接線ベクトル

        return STRAFE_ATTRACTION_COEFF * self._unit_side_sign(unit) * tangent

    @staticmethod
    def _unit_side_sign(unit: MobileSuit) -> int:
        """ユニットごとに固定の左右（+1 / -1）を返す.

        `hash()` はプロセスごとに変わるため、UUID 文字列を数値に変換して使う。
        """
        uid_int = int(str(unit.id).replace("-", ""), 16)
        return 1 if uid_int % 2 == 0 else -1

    def _hit_and_away_target_repulsion(
        self, pos_unit: np.ndarray, target: MobileSuit | None
    ) -> np.ndarray:
        """HIT_AND_AWAY 行動時のターゲット斥力ベクトルを返す (Issue #368)."""
        force = np.zeros(3)
        if target is not None:
            vec_away = pos_unit - target.position.to_numpy()
            dist = float(np.linalg.norm(vec_away))
            if dist > 0:
                force += 2.0 * vec_away / dist
        return force

    def _disengage_force(
        self, unit: MobileSuit, pos_unit: np.ndarray, target: MobileSuit | None
    ) -> np.ndarray:
        """仕切り直しの力を返す. ターゲットから離れる向きを横へ傾ける.

        真後ろに下がると、追ってくる相手との距離が開かないため。
        横の向きは `_unit_side_sign()` で固定し、毎ステップ左右が入れ替わらないようにする。
        """
        if target is None:
            return np.zeros(3)
        away = pos_unit - target.position.to_numpy()
        away[1] = 0.0
        dist = float(np.linalg.norm(away))
        away = away / dist if dist > 1e-6 else np.array([1.0, 0.0, 0.0])
        lateral = np.cross(np.array([0.0, 1.0, 0.0]), away) * self._unit_side_sign(unit)
        angle = math.radians(DISENGAGE_LATERAL_ANGLE_DEG)
        force = DISENGAGE_REPULSION_COEFF * (
            math.cos(angle) * away + math.sin(angle) * lateral
        )
        return self._suppress_boundary_approach(pos_unit, force)

    def _needs_flank_reentry(self, unit: MobileSuit) -> bool:
        """射撃武器の無い機体が、仕切り直しの後に再突入する期間かを返す."""
        resources = self.unit_resources[str(unit.id)]  # type: ignore[attr-defined]
        return (
            resources.get("disengage") is None
            and float(self.elapsed_time) < resources.get("ranged_preference_until", 0.0)  # type: ignore[attr-defined]
            and all(is_melee_weapon(w) for w in unit.weapons)
        )

    def _reentry_flank_attraction(
        self, pos_unit: np.ndarray, target: MobileSuit
    ) -> np.ndarray:
        """ターゲットの側面への引力を返す.

        ターゲットの胴体の向きに対して、自機に近い側の側面を目指す。
        """
        pos_target = target.position.to_numpy()
        heading = self.unit_resources[str(target.id)].get("body_heading_deg", 0.0)  # type: ignore[attr-defined]
        side_rad = math.radians(heading + 90.0)
        side = np.array([math.cos(side_rad), 0.0, math.sin(side_rad)])
        if float(np.dot(pos_unit - pos_target, side)) < 0.0:
            side = -side
        vec = pos_target + side * DISENGAGE_REENTRY_FLANK_OFFSET - pos_unit
        vec[1] = 0.0
        dist = float(np.linalg.norm(vec))
        if dist < 1e-6:
            return np.zeros(3)
        return DISENGAGE_REENTRY_FLANK_COEFF * vec / dist

    def _maneuver_forces(
        self,
        unit: MobileSuit,
        pos_unit: np.ndarray,
        target: MobileSuit,
        current_action: str,
        reference_weapon: Weapon | None,
        dt: float,
    ) -> np.ndarray:
        """ターゲットの周りを回る力（フランキング・ストレイフ・再突入の回り込み）を返す."""
        force = np.zeros(3)
        if current_action not in ("ATTACK", "MOVE"):
            return force
        force += self._flanking_attraction(unit, target, dt)
        if current_action == "ATTACK":
            force += self._strafe_attraction(unit, target, reference_weapon)
        if self._needs_flank_reentry(unit):
            force += self._reentry_flank_attraction(pos_unit, target)
        return force

    def _calculate_potential_field(
        self,
        unit: MobileSuit,
        target: MobileSuit | None = None,
        retreat_points: list[RetreatPoint] | None = None,
        dt: float = 0.1,
    ) -> np.ndarray:
        """ポテンシャルフィールド法による目標方向ベクトルを計算する.

        攻撃ターゲット・脅威敵・味方・マップ境界などの各ソースからの
        引力・斥力を合成して正規化した 3D 単位ベクトルを返す。
        合算結果がゼロベクトルになった場合はランダム方向を返し
        ローカルミニマムを回避する。

        Args:
            unit: 移動するユニット
            target: 攻撃対象ユニット（ATTACK 行動時に強引力を与える）
            retreat_points: 撤退ポイントのリスト（Phase 3-3 用）
            dt: 時間ステップ幅 (s)（フランキング EN 消費計算に使用）

        Returns:
            3D 単位ベクトル（XZ 平面）
        """
        if retreat_points is None:
            retreat_points = []

        pos_unit = unit.position.to_numpy()
        unit_id = str(unit.id)
        current_action = self.unit_resources[unit_id].get("current_action", "MOVE")  # type: ignore[attr-defined]
        total_force = np.zeros(3)

        # 移動判断の基準武器は _select_weapon_fuzzy の選択結果に揃える (Issue #393)
        reference_weapon = self._get_reference_weapon(unit, target)
        engagement = self._engagement_range(unit, reference_weapon)
        self.unit_resources[unit_id]["engagement_range"] = engagement  # type: ignore[attr-defined]

        # 1. 攻撃ターゲットへの力 (ATTACK 行動かつターゲット選択済みの場合)
        if current_action == "ATTACK":
            total_force += self._attack_target_attraction(
                unit, pos_unit, target, engagement
            )

        # 1b. BOOST_DASH・ENGAGE_MELEE: ターゲットへの突入
        if current_action in ("BOOST_DASH", "ENGAGE_MELEE"):
            total_force += self._dash_target_attraction(pos_unit, target)

        # 2. MOVE 行動時の最近敵への引力（RETREAT 時は撤退ポイントへ向かうため除外）
        # ATTACK でもターゲットを見失った（索敵が外れた）ときは同じ引力で探しに行く。
        if current_action == "MOVE" or (current_action == "ATTACK" and target is None):
            total_force += self._closest_enemy_attraction(
                unit, pos_unit, reference_weapon, engagement
            )

        # 2b. HIT_AND_AWAY: ターゲットを斥力源として離脱移動 (Issue #368)
        if current_action == "HIT_AND_AWAY":
            total_force += self._hit_and_away_target_repulsion(pos_unit, target)

        # 2c. DISENGAGE: ターゲットから斜め後ろへ下がる
        if current_action == "DISENGAGE":
            total_force += self._disengage_force(unit, pos_unit, target)

        # 3. 高脅威敵（自機射程外）への斥力
        weapon_range = float(reference_weapon.range) if reference_weapon else 0.0
        total_force += self._threat_enemy_repulsion(unit, pos_unit, weapon_range)

        # 3b. 敵との最小間隔 (ENEMY_MIN_SEPARATION 以内)
        total_force += self._enemy_separation_repulsion(unit, pos_unit)

        # 4. 味方ユニットへの弱い斥力 (ALLY_REPULSION_RADIUS 以内)
        total_force += self._ally_repulsion(unit, pos_unit)

        # 4b. 小隊の後衛を前衛の後方へ引き寄せる
        total_force += self._formation_force(  # type: ignore[attr-defined]
            unit, pos_unit, engagement, current_action
        )

        # 5. マップ境界への斥力 (BOUNDARY_MARGIN 以内)
        total_force += self._boundary_repulsion(pos_unit)

        # 6. 撤退ポイントへの強引力 (RETREAT 行動時のみ、Phase 3-3)
        if current_action == "RETREAT":
            applicable_rps = [
                rp
                for rp in retreat_points
                if rp.team_id is None or rp.team_id == unit.team_id
            ]
            total_force += self._retreat_points_attraction(pos_unit, applicable_rps)

        # 7. フランキング・ストレイフ・再突入の回り込み（ターゲット存在時のみ）
        if target is not None:
            total_force += self._maneuver_forces(
                unit, pos_unit, target, current_action, reference_weapon, dt
            )

        # 正規化 — ゼロベクトル時はランダム方向でローカルミニマムを回避
        total_force[1] = 0.0  # Y 成分を XZ 平面に固定
        magnitude = float(np.linalg.norm(total_force))
        if magnitude < 1e-6:
            angle = random.uniform(0.0, 2.0 * math.pi)
            direction = np.array([math.cos(angle), 0.0, math.sin(angle)])
        else:
            direction = total_force / magnitude

        # 合力に斥力として足すと、引力と釣り合って縁で止まる。そのため向きを決めた後に曲げる。
        return self._steer_around_obstacles(unit, direction, target)

    def _process_movement(
        self,
        actor: MobileSuit,
        pos_actor: np.ndarray,
        pos_target: np.ndarray,
        diff_vector: np.ndarray,
        distance: float,
        dt: float = 0.1,
        target: MobileSuit | None = None,
    ) -> None:
        """移動処理を実行する（ポテンシャルフィールドによる自律移動）."""
        if distance == 0 and not self._is_stepping(actor):  # type: ignore[attr-defined]
            return

        # ポテンシャルフィールドで目標方向を算出し、慣性モデルで位置・速度を更新
        desired_direction = self._calculate_potential_field(
            actor,
            target,
            self.retreat_points,  # type: ignore[attr-defined]
            dt,
        )
        self._apply_inertia(actor, desired_direction, dt)

        if self._should_log_move(actor, distance):
            self.logs.append(  # type: ignore[attr-defined]
                BattleLog(
                    timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                    actor_id=actor.id,
                    action_type="MOVE",
                    message=f"{self._format_actor_name(actor)}が移動中 (残距離: {int(distance)}m)",  # type: ignore[attr-defined]
                    position_snapshot=actor.position,
                    velocity_snapshot=Vector3.from_numpy(
                        self.unit_resources[str(actor.id)]["velocity_vec"]  # type: ignore[attr-defined]
                    ),
                    heading=self.unit_resources[str(actor.id)].get(  # type: ignore[attr-defined]
                        "body_heading_deg"
                    ),
                )
            )

    def _should_log_move(self, actor: MobileSuit, distance: float) -> bool:
        """MOVE ログを出すかを返す. ログ量を抑えるため、残距離が短いときは出さない.

        ステップ中も出さない。MOVE ログは移動後の位置を持つため、
        速いステップ中に出すと、再生で 1 ステップ分先へ飛ぶ。
        """
        return distance >= MOVE_LOG_MIN_DIST and not self._is_stepping(actor)  # type: ignore[attr-defined]

    def _apply_inertia(
        self,
        actor: MobileSuit,
        desired_direction: np.ndarray,
        dt: float,
    ) -> None:
        """慣性モデルによる速度・位置更新.

        旋回制限・加速制限を適用したうえで速度ベクトルと位置を更新する。
        `unit_resources` の `velocity_vec` / `movement_heading_deg` を更新し、
        `actor.position` を書き換える。鍔迫り合いの押し離しは、
        機体自身の速度とは別に位置へ加える。ステップ中は慣性を使わず、ステップだけを進める。

        Args:
            actor: 移動対象ユニット
            desired_direction: 目標方向の単位ベクトル (3D, XZ平面)
            dt: 時間ステップ幅 (s)
        """
        if self._advance_step(actor, dt):  # type: ignore[attr-defined]
            return

        unit_id = str(actor.id)
        resources = self.unit_resources[unit_id]  # type: ignore[attr-defined]

        current_velocity: np.ndarray = resources["velocity_vec"]
        current_heading: float = resources["movement_heading_deg"]

        # 目標方向のヘッディング角度を計算 (XZ 平面での atan2)
        desired_heading = math.degrees(
            math.atan2(float(desired_direction[2]), float(desired_direction[0]))
        )

        # 1. 旋回制限
        max_rotation = actor.max_turn_rate * actor.turning_bonus * dt
        if resources.get("current_action") == "DISENGAGE":
            pilot = self.unit_pilot_stats.get(unit_id, PilotStats())  # type: ignore[attr-defined]
            max_rotation *= disengage_turn_multiplier(pilot)
        angular_diff = ((desired_heading - current_heading + 180) % 360) - 180
        actual_rotation = max(-max_rotation, min(max_rotation, angular_diff))
        new_heading = current_heading + actual_rotation

        # 2. 加速・減速制限
        current_speed = float(np.linalg.norm(current_velocity))
        body_heading: float = resources.get("body_heading_deg", new_heading)
        effective_max_speed = (
            actor.max_speed
            * self._get_terrain_modifier(actor)
            * facing_speed_modifier(body_heading, new_heading)
        )
        # 後退中はブースト中でも倍率を掛けない。ブーストを終えるのは `_check_boost_cancel()`。
        if resources.get("is_boosting", False) and not is_backpedaling(
            body_heading, new_heading
        ):
            effective_max_speed *= getattr(
                actor, "boost_speed_multiplier", DEFAULT_BOOST_SPEED_MULTIPLIER
            )

        effective_max_speed *= self._suppression_speed_multiplier(  # type: ignore[attr-defined]
            resources, new_heading
        )

        # 上限を超えた分は減速度で落とす。向きを変えた瞬間に止まらないようにするため。
        if current_speed < effective_max_speed:
            new_speed = min(
                current_speed + actor.acceleration * actor.acceleration_bonus * dt,
                effective_max_speed,
            )
        else:
            new_speed = max(current_speed - actor.deceleration * dt, 0.0)

        # 新しい方向ベクトルと速度ベクトルを計算 (XZ 平面、Y=0)
        heading_rad = math.radians(new_heading)
        new_direction = np.array([math.cos(heading_rad), 0.0, math.sin(heading_rad)])
        new_velocity = new_direction * new_speed

        # 3. 位置更新
        pos_actor = actor.position.to_numpy()
        new_pos = (
            pos_actor
            + new_velocity * dt
            + self._advance_knockback(resources, pos_actor, dt)
        )

        new_pos, edge_normal = self._keep_out_of_obstacles(pos_actor, new_pos)
        if edge_normal is not None:
            # 縁へ向かう速度の成分を消し、縁に沿って滑らせる。
            inward_speed = min(0.0, float(np.dot(new_velocity, edge_normal)))
            new_velocity = new_velocity - inward_speed * edge_normal

        # unit_resources を更新
        resources["velocity_vec"] = new_velocity
        resources["movement_heading_deg"] = new_heading

        # 位置を更新
        actor.position = Vector3.from_numpy(new_pos)

    def _advance_knockback(
        self, resources: dict, pos_unit: np.ndarray, dt: float
    ) -> np.ndarray:
        """鍔迫り合いの押し離しを `dt` 秒進め、その間の移動量を返す.

        マップの外へ出る分は境界で止める。`_boundary_repulsion()` では押し戻せない速さのため。
        """
        knockback = resources.get("knockback")
        if knockback is None:
            return np.zeros(3)
        displacement, resources["knockback"] = advance_knockback(knockback, dt)
        map_min, map_max = self.map_bounds  # type: ignore[attr-defined]
        for axis in (0, 2):
            moved = pos_unit[axis] + displacement[axis]
            if displacement[axis] < 0.0 and moved < map_min:
                displacement[axis] = min(0.0, map_min - pos_unit[axis])
            elif displacement[axis] > 0.0 and moved > map_max:
                displacement[axis] = max(0.0, map_max - pos_unit[axis])
        return displacement

    def _get_terrain_grade(self, unit: MobileSuit) -> str:
        """現在の環境での地形適正ランクを返す.

        機体にこの環境のキーが無ければ、環境タイプの既定ランクを使う。
        """
        terrain_adaptability: dict[str, str] = (
            getattr(unit, "terrain_adaptability", None) or {}
        )
        return terrain_adaptability.get(self.environment, self.default_terrain_grade)

    def _get_terrain_modifier(self, unit: MobileSuit) -> float:
        """地形適正による速度の補正係数を取得."""
        modifier = TERRAIN_ADAPTABILITY_MODIFIERS.get(
            self._get_terrain_grade(unit), 1.0
        )

        # 重力井戸効果: 機動性をさらに低下
        if "GRAVITY_WELL" in self.special_effects:  # type: ignore[attr-defined]
            gravity = SPECIAL_ENVIRONMENT_EFFECTS["GRAVITY_WELL"]
            modifier *= gravity["mobility_multiplier"]

        return modifier

    def _check_boost_cancel(
        self,
        actor: MobileSuit,
        target: MobileSuit | None,
        dt: float,
    ) -> bool:
        """ブーストキャンセル判定を実行し、キャンセルが必要なら状態を更新する (Phase B).

        以下いずれかの条件を満たすとブーストを終了させる:
        1. boost_elapsed >= boost_max_duration
        2. current_en <= 0 (EN 切れ)
        3. 後退中（胴体を向けた方と逆へ動いている）
        4. ターゲットが MELEE_BOOST_ARRIVAL_RANGE (100m) 以内
        5. 慣性考慮キャンセル: 停止予想位置から遠距離武器の max_range 以内に入っている

        格闘への突入（ENGAGE_MELEE）では、条件 4・5 の代わりに
        `_melee_arrival_range()` 以内で終える。射撃武器も持つ機体が、斬る前に止まるため。
        射程まで詰めるブースト（`is_closing_to_range`）にも条件 5 は使わない。
        射程に入れば行動が変わって終わり、手前で終えると加速する前に止まるため。

        Args:
            actor: ブースト中のユニット
            target: 現在のターゲット（None の場合は条件 4/5 をスキップ）
            dt: 時間ステップ幅 (s)

        Returns:
            True: ブーストをキャンセルした（is_boosting を False に変更）
            False: ブーストを継続
        """
        unit_id = str(actor.id)
        resources = self.unit_resources[unit_id]  # type: ignore[attr-defined]

        if not resources.get("is_boosting", False):
            return False

        boost_max_duration = getattr(
            actor, "boost_max_duration", DEFAULT_BOOST_MAX_DURATION
        )
        boost_elapsed = resources.get("boost_elapsed", 0.0)
        current_en = resources.get("current_en", 0.0)

        cancel_reason: str | None = None
        reason_code: str | None = None

        # 条件 1: 最大継続時間超過
        if boost_elapsed >= boost_max_duration:
            cancel_reason = f"max_duration ({boost_max_duration}s) 到達"

        # 条件 2: EN 切れ
        elif current_en <= 0:
            cancel_reason = "EN 枯渇"
            reason_code = EN_DEPLETED_REASON_CODE

        # 条件 3: 後退中
        elif is_unit_backpedaling(resources):
            cancel_reason = "後退中"

        elif target is not None:
            cancel_reason = self._target_boost_cancel_reason(actor, target)

        if cancel_reason is None:
            return False

        self._end_boost(actor, cancel_reason, reason_code)
        return True

    def _target_boost_cancel_reason(
        self, actor: MobileSuit, target: MobileSuit
    ) -> str | None:
        """ターゲットとの位置関係でブーストを終える理由を返す. 終えないなら None."""
        resources = self.unit_resources[str(actor.id)]  # type: ignore[attr-defined]
        pos_actor = actor.position.to_numpy()
        pos_target = target.position.to_numpy()
        distance_to_target = float(np.linalg.norm(pos_target - pos_actor))

        if resources.get("current_action") == "ENGAGE_MELEE":
            arrival_range = self._melee_arrival_range(actor)
            if distance_to_target <= arrival_range:
                return f"格闘の間合い ({arrival_range:.0f}m) 以内"
            return None

        # 条件 4: ターゲットが格闘到達射程内
        if distance_to_target <= MELEE_BOOST_ARRIVAL_RANGE:
            return f"格闘到達射程 ({MELEE_BOOST_ARRIVAL_RANGE}m) 以内"

        if resources.get("is_closing_to_range", False):
            return None

        # 条件 5: 慣性考慮キャンセル判定
        # 使用予定の遠距離武器を取得
        ranged_weapon = next(
            (
                w
                for w in actor.weapons
                if not w.is_melee
                and resources["weapon_states"]
                .get(str(w.id), {})
                .get("cooldown_remaining_sec", 0.0)
                == 0.0
                and (
                    resources["weapon_states"].get(str(w.id), {}).get("current_ammo")
                    is None
                    or resources["weapon_states"]
                    .get(str(w.id), {})
                    .get("current_ammo", 0)
                    > 0
                )
            ),
            None,
        )
        current_velocity: np.ndarray = resources["velocity_vec"]
        current_speed = float(np.linalg.norm(current_velocity))
        deceleration = actor.deceleration
        if ranged_weapon is None or deceleration <= 0 or current_speed <= 0:
            return None

        # 停止距離: d_stop = v² / (2 × deceleration)
        d_stop = (current_speed**2) / (2.0 * deceleration)
        stop_pos = pos_actor + current_velocity / current_speed * d_stop
        d_to_target_from_stop = float(np.linalg.norm(pos_target - stop_pos))
        if d_to_target_from_stop > ranged_weapon.range:
            return None
        return (
            f"慣性考慮キャンセル (停止予想位置からの射程内: "
            f"{d_to_target_from_stop:.0f}m <= {ranged_weapon.range}m)"
        )

    @staticmethod
    def _longest_melee_weapon(actor: MobileSuit) -> Weapon | None:
        """射程が最も長い格闘武器を返す. 格闘武器が無ければ None."""
        return max(
            (w for w in actor.weapons if is_melee_weapon(w)),
            key=lambda w: w.range,
            default=None,
        )

    def _melee_arrival_range(self, actor: MobileSuit) -> float:
        """格闘への突入でブーストを終える距離を返す. 踏み込んで斬れる距離にする."""
        weapon = self._longest_melee_weapon(actor)
        if weapon is None:
            return MELEE_BOOST_ARRIVAL_RANGE
        return min(MELEE_LUNGE_REACH, float(weapon.range))

    def _start_boost(self, actor: MobileSuit) -> None:
        """ブーストを開始して BOOST_START ログを記録する."""
        resources = self.unit_resources[str(actor.id)]  # type: ignore[attr-defined]
        resources["is_boosting"] = True
        resources["boost_elapsed"] = 0.0
        self.logs.append(  # type: ignore[attr-defined]
            BattleLog(
                timestamp=float(self.elapsed_time),  # type: ignore[attr-defined]
                actor_id=actor.id,
                action_type="BOOST_START",
                message=(
                    f"{self._format_actor_name(actor)} がブーストダッシュを開始した！"  # type: ignore[attr-defined]
                ),
                position_snapshot=actor.position,
                details=en_log_details(resources["current_en"]),
            )
        )

    def _end_boost(
        self, actor: MobileSuit, cancel_reason: str, reason_code: str | None = None
    ) -> None:
        """ブーストを終えて再使用待ちを始め、BOOST_END ログを記録する."""
        resources = self.unit_resources[str(actor.id)]  # type: ignore[attr-defined]
        resources["is_boosting"] = False
        resources["boost_cooldown_remaining"] = getattr(
            actor, "boost_cooldown", DEFAULT_BOOST_COOLDOWN
        )
        self._log_boost_end(
            actor, cancel_reason, reason_code, resources.get("current_en", 0.0)
        )

    def _log_boost_end(
        self,
        actor: MobileSuit,
        cancel_reason: str,
        reason_code: str | None,
        current_en: float,
    ) -> None:
        """BOOST_END ログを追記する."""
        details: dict = {"reason": cancel_reason, **en_log_details(current_en)}
        if reason_code is not None:
            details["reason_code"] = reason_code

        self.logs.append(  # type: ignore[attr-defined]
            BattleLog(
                timestamp=float(self.elapsed_time),  # type: ignore[attr-defined]
                actor_id=actor.id,
                action_type="BOOST_END",
                message=(
                    f"{self._format_actor_name(actor)} のブーストが終了した"  # type: ignore[attr-defined]
                    f" (理由: {cancel_reason})"
                ),
                position_snapshot=actor.position,
                details=details,
            )
        )

    def _search_movement(self, actor: MobileSuit, dt: float = 0.1) -> None:
        """索敵移動: 未発見の敵を探すための移動."""
        # 敵対勢力を特定 (team_idが異なるユニットが敵)
        potential_targets = [
            u
            for u in self.units
            if u.current_hp > 0 and u.team_id != actor.team_id  # type: ignore[attr-defined]
        ]

        if not potential_targets:
            return

        pos_actor = actor.position.to_numpy()
        unit_id = str(actor.id)

        # LOS 喪失済みの最終既知座標がある場合はそこへ向かう（Phase A）
        last_known = self.unit_resources[unit_id].get("last_known_enemy_position", {})  # type: ignore[attr-defined]
        if last_known:
            # 最も近い最終既知座標を選ぶ
            best_pos: np.ndarray | None = None
            best_dist = float("inf")
            for pos_list in last_known.values():
                p = np.array(pos_list)
                d = float(np.linalg.norm(p - pos_actor))
                if d < best_dist:
                    best_dist = d
                    best_pos = p
            if best_pos is not None:
                diff_vector = best_pos - pos_actor
                distance = float(np.linalg.norm(diff_vector))
                if distance > 0:
                    desired_direction = self._calculate_potential_field(
                        actor,
                        target=None,
                        retreat_points=self.retreat_points,  # type: ignore[attr-defined]
                        dt=dt,
                    )
                    self._apply_inertia(actor, desired_direction, dt)
                    if self._should_log_move(actor, distance):
                        self.logs.append(  # type: ignore[attr-defined]
                            BattleLog(
                                timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                                actor_id=actor.id,
                                action_type="MOVE",
                                message=(
                                    f"{self._format_actor_name(actor)}が最終目撃地点へ向かっている"  # type: ignore[attr-defined]
                                    f" (残距離: {int(distance)}m)"
                                ),
                                position_snapshot=actor.position,
                                velocity_snapshot=Vector3.from_numpy(
                                    self.unit_resources[unit_id]["velocity_vec"]  # type: ignore[attr-defined]
                                ),
                            )
                        )
                    return

        # 最も近い敵の方向へ移動（まだ発見していなくても）
        closest_enemy = min(
            potential_targets,
            key=lambda t: np.linalg.norm(t.position.to_numpy() - pos_actor),
        )

        pos_target = closest_enemy.position.to_numpy()
        diff_vector = pos_target - pos_actor
        distance = float(np.linalg.norm(diff_vector))

        if distance == 0:
            return

        # ポテンシャルフィールドで目標方向を算出し、慣性モデルで移動
        desired_direction = self._calculate_potential_field(
            actor,
            target=None,
            retreat_points=self.retreat_points,  # type: ignore[attr-defined]
            dt=dt,
        )
        self._apply_inertia(actor, desired_direction, dt)

        if self._should_log_move(actor, distance):
            self.logs.append(  # type: ignore[attr-defined]
                BattleLog(
                    timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                    actor_id=actor.id,
                    action_type="MOVE",
                    message=f"{self._format_actor_name(actor)}が索敵中 (残距離: {int(distance)}m)",  # type: ignore[attr-defined]
                    position_snapshot=actor.position,
                    velocity_snapshot=Vector3.from_numpy(
                        self.unit_resources[str(actor.id)]["velocity_vec"]  # type: ignore[attr-defined]
                    ),
                )
            )
