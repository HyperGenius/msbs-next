# backend/app/engine/combat.py
"""攻撃・命中・ダメージ・破壊処理のミックスイン."""

import math
import random
from typing import TYPE_CHECKING

import numpy as np

from app.engine.battle_utils import en_log_details, is_melee_weapon
from app.engine.build_diagnosis import (
    BlockedReason,
    attack_diagnosis,
    blocked_attack_diagnosis,
)
from app.engine.calculator import (
    PilotStats,
    calculate_critical_chance,
    calculate_damage_variance,
    calculate_hit_chance,
    calculate_mobility_evasion,
    distance_penalty_reduction,
)
from app.engine.constants import (
    ATTACK_SIGMOID_K,
    ATTACK_SIGMOID_MIDPOINT,
    CLOSE_RANGE,
    COMBO_BASE_CHANCE,
    COMBO_CHAIN_DECAY,
    COMBO_DAMAGE_MULTIPLIER,
    COMBO_MAX_CHAIN,
    DEFAULT_FIRE_ARC_DEG,
    DEFAULT_PART_HIT_WEIGHT,
    DEFENSE_SIGMOID_K,
    DEFENSE_SIGMOID_MIDPOINT,
    EN_SHORTAGE_REASON_CODE,
    LONG_RANGE_AIM_REDUCTION_PER_LEVEL,
    MAX_ATTACK_BONUS,
    MAX_DEFENSE_REDUCTION,
    MAX_DISTANCE_PENALTY_REDUCTION,
    MELEE_CLOSE_ACCURACY_BONUS,
    MELEE_MID_ACCURACY_BONUS,
    MELEE_RANGE,
    MINOVSKY_RANGED_ACCURACY_PENALTY,
    MINOVSKY_RANGED_PENALTY_REF_DISTANCE,
    PART_DIFFICULTY_DECAY_FLOOR,
    PART_DIFFICULTY_DECAY_RANGE,
    PART_HIT_DIFFICULTY,
    PART_HIT_WEIGHTS,
    RANGED_CLOSE_ACCURACY_PENALTY,
    RANGED_MID_ACCURACY_PENALTY,
    SECTOR_ACCURACY_MODIFIERS,
    SECTOR_DAMAGE_MODIFIERS,
    SECTOR_FRONT_DEG,
    SECTOR_FRONT_SIDE_DEG,
    SECTOR_REAR_SIDE_DEG,
    SPECIAL_ENVIRONMENT_EFFECTS,
    TERRAIN_ADAPTABILITY_HIT_BONUS,
    get_weapon_slot_role_for_weapon,
)
from app.engine.engagement import record_attack
from app.engine.step_move import step_hit_multiplier
from app.models.models import (
    DEFAULT_AIM_DISTRIBUTION,
    BattleLog,
    MobileSuit,
    Obstacle,
    PartState,
    Vector3,
    Weapon,
)

if TYPE_CHECKING:
    pass


def has_los(
    pos_a: np.ndarray,
    pos_b: np.ndarray,
    obstacles: "list[Obstacle]",
) -> bool:
    """pos_a から pos_b への視線が障害物に遮られていないか判定する（3D Ray-Sphere 交差判定）.

    障害物を 3D 球体としてモデル化し、Y 軸（高度）も考慮する。
    a = |unit_dir|² = 1 なので簡略化した判別式を使用する。

    Args:
        pos_a: 射撃者の位置 (3D numpy 配列)
        pos_b: ターゲットの位置 (3D numpy 配列)
        obstacles: 障害物リスト

    Returns:
        True: LOS あり（視線が通っている）
        False: LOS なし（障害物で遮断されている）
    """
    if not obstacles:
        return True

    direction = pos_b - pos_a
    dist = float(np.linalg.norm(direction))
    if dist < 1e-6:
        return True
    unit_dir = direction / dist

    for obs in obstacles:
        obs_center = np.array([obs.position.x, obs.position.y, obs.position.z])
        oc = pos_a - obs_center
        b = 2.0 * np.dot(oc, unit_dir)
        c = np.dot(oc, oc) - obs.radius**2
        discriminant = b**2 - 4.0 * c
        if discriminant < 0:
            continue
        t = (-b - math.sqrt(discriminant)) / 2.0
        if 0.0 < t < dist:
            return False
    return True


# ---------------------------------------------------------------------------
# シグモイドダメージ計算ヘルパー関数 (Phase E-1)
# ---------------------------------------------------------------------------


def _sigmoid_attack(total_atk: float) -> float:
    """攻撃力補正率をシグモイド関数で計算する.

    Args:
        total_atk: 合計攻撃力スコア（MS射撃/格闘適性スコア + パイロット SHT/MEL）

    Returns:
        攻撃力補正率（0.0〜MAX_ATTACK_BONUS = 0.50）
    """
    return MAX_ATTACK_BONUS / (
        1.0 + math.exp(-ATTACK_SIGMOID_K * (total_atk - ATTACK_SIGMOID_MIDPOINT))
    )


def _sigmoid_defense(total_def: float) -> float:
    """防御軽減率をシグモイド関数で計算する.

    Args:
        total_def: 合計防御力スコア（MS装甲 + パイロット TOU）

    Returns:
        防御軽減率（0.0〜MAX_DEFENSE_REDUCTION = 0.50）
    """
    return MAX_DEFENSE_REDUCTION / (
        1.0 + math.exp(-DEFENSE_SIGMOID_K * (total_def - DEFENSE_SIGMOID_MIDPOINT))
    )


def _shooting_aptitude_score(unit: MobileSuit) -> float:
    """MS 射撃適性を数値スコアに変換する (Phase E-1: スタブ).

    Phase E-2 で本格実装予定。現在は 0 を返すことで aptitude 乗算との二重適用を避け、
    パイロット SHT のみがシグモイド入力に寄与する。

    Args:
        unit: 対象 MS ユニット

    Returns:
        射撃適性スコア（Phase E-1 では常に 0.0）
    """
    return 0.0


def _melee_aptitude_score(unit: MobileSuit) -> float:
    """MS 格闘適性を数値スコアに変換する (Phase E-1: スタブ).

    Phase E-2 で本格実装予定。現在は 0 を返すことで aptitude 乗算との二重適用を避け、
    パイロット MEL のみがシグモイド入力に寄与する。

    Args:
        unit: 対象 MS ユニット

    Returns:
        格闘適性スコア（Phase E-1 では常に 0.0）
    """
    return 0.0


def calculate_attack_sector(
    attacker_pos: np.ndarray,
    target_pos: np.ndarray,
    target_heading_deg: float,
) -> str:
    """攻撃者がターゲットのどのセクタから攻撃しているかを返す (Phase E-3)."""
    dx = attacker_pos[0] - target_pos[0]
    dz = attacker_pos[2] - target_pos[2]
    attack_dir_deg = math.degrees(math.atan2(dz, dx))
    raw_diff = attack_dir_deg - target_heading_deg
    angle_diff = abs(((raw_diff + 180) % 360) - 180)

    if angle_diff <= SECTOR_FRONT_DEG:
        return "FRONT"
    elif angle_diff <= SECTOR_FRONT_SIDE_DEG:
        return "FRONT_SIDE"
    elif angle_diff <= SECTOR_REAR_SIDE_DEG:
        return "REAR_SIDE"
    else:
        return "REAR"


# 部位選択専用のRNG (Issue #503)。命中判定・クリティカル判定・ダメージ乱数・
# 格闘コンボ等は共有の `random` モジュールの状態（グローバルストリーム）を
# 直接消費しており、`random.seed()` を使ったバトル結果の再現性（sim_bench等の
# バランス検証ツール）がその消費順序に依存している。determine_hit_part() が
# 同じグローバルストリームから乱数を消費すると、それらの後続の乱数列がずれて
# 既存の戦闘結果に影響してしまうため、部位選択専用に独立したRNGインスタンスを
# 用いて分離する（Copilotレビュー指摘, PR #508）。
_part_hit_rng = random.Random()


def _part_distance_decay(part_name: str, distance: float) -> float:
    """距離による部位命中難易度の減衰係数を返す (Issue #505 Phase 4).

    距離が伸びるほど難易度の高い部位（頭部等）の重みを減衰させ、距離0では
    減衰なし(1.0)、PART_DIFFICULTY_DECAY_RANGE 以遠では
    PART_DIFFICULTY_DECAY_FLOOR まで減衰した値で頭打ちになる。難易度0の部位
    （胴体等）は距離によらず常に1.0を返す。
    """
    difficulty = PART_HIT_DIFFICULTY.get(part_name, 0.0)
    if difficulty <= 0.0:
        return 1.0
    normalized_distance = min(max(distance, 0.0) / PART_DIFFICULTY_DECAY_RANGE, 1.0)
    return 1.0 - difficulty * normalized_distance * (1.0 - PART_DIFFICULTY_DECAY_FLOOR)


def determine_hit_part(
    attacker: MobileSuit,
    target: MobileSuit,
    weapon: Weapon,
    attack_sector: str,
    distance: float,
) -> str | None:
    """命中部位を決定する（本実装, Issue #505 Phase 4）.

    武器ごとの狙う部位配分 (weapon.aim_distribution) を基準に、攻撃セクタ別の
    露出係数 (PART_HIT_WEIGHTS) と、距離による命中難易度減衰
    (PART_HIT_DIFFICULTY 等) を掛け合わせた重みで確率的に部位を選択する
    （Issue #503 Phase 2 の暫定ロジックを置き換え）。

    欠損部位（target.parts に存在しない部位）や既に破壊済みの部位は選択対象
    から除外される。除外により重みの合計が変化しても `random.choices` が
    残りの重みを相対比で正規化するため、狙う部位配分に含まれていた欠損部位の
    配分は自動的に他の実在部位へ比例再配分される（明示的な再配分処理は不要）。

    Args:
        attacker: 攻撃ユニット（将来のパイロットスキル補正等で使用予定、現状未使用）
        target: 攻撃対象
        weapon: 攻撃に使用した武器（aim_distribution を保持する）
        attack_sector: 攻撃方向 (FRONT/FRONT_SIDE/REAR_SIDE/REAR)
        distance: 攻撃距離(m)

    Returns:
        命中した部位名。target に選択可能な部位が1つも無い場合は None。
    """
    del attacker  # 将来のパイロットスキル補正等で使用予定 (現状は未使用)

    eligible_parts = [name for name, part in target.parts.items() if not part.destroyed]
    if not eligible_parts:
        return None

    aim_distribution = (
        getattr(weapon, "aim_distribution", None) or DEFAULT_AIM_DISTRIBUTION
    )
    sector_weights = PART_HIT_WEIGHTS.get(attack_sector, PART_HIT_WEIGHTS["FRONT_SIDE"])
    weights = [
        aim_distribution.get(name, 0.0)
        * sector_weights.get(name, DEFAULT_PART_HIT_WEIGHT)
        * _part_distance_decay(name, distance)
        for name in eligible_parts
    ]
    if sum(weights) <= 0.0:
        # 狙う部位配分が実在部位のいずれにも割り当てられていない縮退ケース
        # （例: 頭部100%配分の武器が、頭部欠損機体を攻撃した場合）の安全策として
        # 均等重みにフォールバックする
        weights = [1.0] * len(eligible_parts)
    return _part_hit_rng.choices(eligible_parts, weights=weights, k=1)[0]


class CombatMixin:
    """攻撃・命中・ダメージ・破壊処理のミックスイン."""

    def _get_or_init_weapon_state(self, weapon: Weapon, resources: dict) -> dict:
        """武器状態を取得または初期化する."""
        weapon_state = resources["weapon_states"].get(weapon.id)
        if not weapon_state:
            weapon_state = {
                "current_ammo": weapon.max_ammo
                if weapon.max_ammo is not None
                else None,
                "cooldown_remaining_sec": 0.0,  # 残りクールダウン時間（秒）(Phase 6-2)
            }
            resources["weapon_states"][weapon.id] = weapon_state
        return weapon_state

    @staticmethod
    def _get_accuracy_modifier(distance: float, weapon_type: str) -> float:
        """距離と武器種別に応じた命中率補正乗数を返す (Phase C).

        Args:
            distance: ターゲットまでの距離 (m)
            weapon_type: 武器種別 ("MELEE" / "CLOSE_RANGE" / "RANGED" など)

        Returns:
            命中率に乗算する補正値 (0.4〜1.5)
        """
        if weapon_type in ("MELEE", "CLOSE_RANGE"):
            if distance <= MELEE_RANGE:
                return MELEE_CLOSE_ACCURACY_BONUS  # 1.5
            if distance <= CLOSE_RANGE:
                return MELEE_MID_ACCURACY_BONUS  # 1.2
            return 0.8
        else:
            if distance <= MELEE_RANGE:
                return RANGED_CLOSE_ACCURACY_PENALTY  # 0.4
            if distance <= CLOSE_RANGE:
                return RANGED_MID_ACCURACY_PENALTY  # 0.7
            return 1.0

    def _get_minovsky_hit_multiplier(self, weapon: Weapon, distance: float) -> float:
        """ミノフスキー濃度による射撃の命中率倍率を返す.

        遠いほど倍率が下がり、MINOVSKY_RANGED_PENALTY_REF_DISTANCE 以上で一定になる。
        格闘武器は影響を受けず 1.0 を返す。
        """
        is_melee_weapon = getattr(
            weapon, "weapon_type", "RANGED"
        ) == "MELEE" or getattr(weapon, "is_melee", False)
        m = self.minovsky_density  # type: ignore[attr-defined]
        if is_melee_weapon or m <= 0.0:
            return 1.0
        distance_ratio = min(1.0, distance / MINOVSKY_RANGED_PENALTY_REF_DISTANCE)
        return 1.0 - MINOVSKY_RANGED_ACCURACY_PENALTY * m * distance_ratio

    def _get_environment_hit_multiplier(self, weapon: Weapon, distance: float) -> float:
        """環境タイプによる射撃の命中率倍率を返す.

        遠いほど倍率が下がり、プロファイルの基準距離以上で一定になる。
        格闘武器とプロファイルが無い場合は 1.0 を返す。
        """
        profile = self.environment_profile  # type: ignore[attr-defined]
        is_melee_weapon = getattr(
            weapon, "weapon_type", "RANGED"
        ) == "MELEE" or getattr(weapon, "is_melee", False)
        if is_melee_weapon or profile is None or profile.ranged_accuracy_penalty <= 0:
            return 1.0
        distance_ratio = min(1.0, distance / profile.ranged_penalty_ref_distance)
        return 1.0 - profile.ranged_accuracy_penalty * distance_ratio

    def _get_terrain_hit_bonus(self, unit: MobileSuit) -> float:
        """地形適正による命中・回避の補正値 (%) を返す."""
        grade = self.get_terrain_grade(unit)  # type: ignore[attr-defined]
        return TERRAIN_ADAPTABILITY_HIT_BONUS.get(grade, 0.0)

    def _check_attack_resources(
        self, weapon: Weapon, weapon_state: dict, resources: dict
    ) -> tuple[bool, str]:
        """攻撃に必要なリソースをチェックする.

        MELEE 武器は弾薬・EN 消費が発生しないため、該当チェックをスキップする (Phase C)。

        Returns:
            tuple[bool, str]: (攻撃可能か, 失敗理由)
        """
        is_melee_weapon = getattr(
            weapon, "weapon_type", "RANGED"
        ) == "MELEE" or getattr(weapon, "is_melee", False)

        # MELEE武器は弾数・EN消費ゼロ（弾切れ/EN不足チェックをスキップ）
        if not is_melee_weapon:
            # 弾数チェック（max_ammoがNoneまたは0の場合は無制限）
            if weapon.max_ammo is not None and weapon.max_ammo > 0:
                current_ammo = weapon_state["current_ammo"]
                if current_ammo is None or current_ammo <= 0:
                    return False, "弾切れ"

            # ENチェック
            if weapon.en_cost > 0:
                current_en = resources["current_en"]
                if current_en < weapon.en_cost:
                    return False, "EN不足"

        # クールダウンチェック
        if weapon_state.get("cooldown_remaining_sec", 0.0) > 0.0:
            remaining = weapon_state["cooldown_remaining_sec"]
            return (
                False,
                f"クールダウン中 (残り{remaining:.1f}s)",
            )

        return True, ""

    def _calculate_hit_chance(
        self, actor: MobileSuit, target: MobileSuit, weapon: Weapon, distance: float
    ) -> tuple[float, float, str]:
        """攻撃の命中判定に使う命中率を計算する. 計算は `_estimate_hit_chance()`."""
        return self._estimate_hit_chance(actor, target, weapon, distance)

    def _estimate_hit_chance(
        self, actor: MobileSuit, target: MobileSuit, weapon: Weapon, distance: float
    ) -> tuple[float, float, str]:
        """命中率を計算する.

        乱数を引かず、ログも出さない。攻撃以外の見積もりにはこちらを使う。
        攻撃の計測が `_calculate_hit_chance()` の呼び出しを数えるため。

        距離補正乗数を適用する（Phase C — 近接戦闘システム）。
        射撃武器にはミノフスキー濃度と環境タイプによる倍率も掛ける。
        地形適正の補正は機体パラメータ補正と同じく乗算補正の後に加算する。

        Returns:
            tuple[float, float, str]: (命中率, 最適距離からの差, 攻撃セクタ)
        """
        distance_from_optimal = abs(distance - weapon.optimal_range)
        dist_penalty = distance_from_optimal * weapon.decay_rate
        evasion_bonus = calculate_mobility_evasion(target.mobility)
        hit_chance = float(weapon.accuracy - dist_penalty - evasion_bonus)

        # プレイヤーの攻撃時はスキル補正を適用
        if actor.side == "PLAYER":
            accuracy_skill_level = self.player_skills.get("accuracy_up", 0)  # type: ignore[attr-defined]
            hit_chance += accuracy_skill_level * 2.0  # +2% / Lv
            hit_chance += self._long_range_aim_bonus(actor, weapon, distance)

        # 敵への攻撃時は回避スキル補正を適用
        if target.side == "PLAYER":
            evasion_skill_level = self.player_skills.get("evasion_up", 0)  # type: ignore[attr-defined]
            hit_chance -= evasion_skill_level * 2.0  # 敵の命中率を -2% / Lv

        # 障害物効果: 命中率をペナルティ
        if "OBSTACLE" in self.special_effects:  # type: ignore[attr-defined]
            obstacle = SPECIAL_ENVIRONMENT_EFFECTS["OBSTACLE"]
            hit_chance -= obstacle["accuracy_penalty"]

        # パイロットステータス補正を適用 (Phase E-2: 全ユニット対応)
        _attacker_stats = self.unit_pilot_stats.get(actor.id_str, PilotStats())  # type: ignore[attr-defined]
        _defender_stats = self.unit_pilot_stats.get(target.id_str, PilotStats())  # type: ignore[attr-defined]
        _is_melee_weapon = getattr(
            weapon, "weapon_type", "RANGED"
        ) == "MELEE" or getattr(weapon, "is_melee", False)
        attacker_dex = _attacker_stats.mel if _is_melee_weapon else _attacker_stats.sht
        defender_int = _defender_stats.intel
        hit_chance = calculate_hit_chance(
            hit_chance,
            distance_from_optimal=distance_from_optimal,
            decay_rate=weapon.decay_rate,
            attacker_dex=attacker_dex,
            defender_int=defender_int,
        )

        # 距離補正乗数を適用 (Phase C — 近接戦闘システム)
        weapon_type = getattr(weapon, "weapon_type", "RANGED")
        # is_melee フラグが True の場合は MELEE 扱い
        if getattr(weapon, "is_melee", False) and weapon_type == "RANGED":
            weapon_type = "MELEE"
        accuracy_modifier = self._get_accuracy_modifier(distance, weapon_type)
        hit_chance = hit_chance * accuracy_modifier

        hit_chance = hit_chance * self._get_minovsky_hit_multiplier(weapon, distance)
        hit_chance = hit_chance * self._get_environment_hit_multiplier(weapon, distance)

        # セクタ補正を適用 (Phase E-3)
        _target_resources = self.unit_resources[target.id_str]  # type: ignore[attr-defined]
        target_heading = _target_resources.get("body_heading_deg", 0.0)
        attack_sector = calculate_attack_sector(
            actor.position.to_numpy(), target.position.to_numpy(), target_heading
        )
        hit_chance = hit_chance * SECTOR_ACCURACY_MODIFIERS[attack_sector]

        # 機体パラメータ補正: 乗算補正後にフラット加算（accuracy_bonus=+N は最終命中率を常に+N%変化させる）
        hit_chance += getattr(actor, "accuracy_bonus", 0.0)
        hit_chance -= getattr(target, "evasion_bonus", 0.0)
        hit_chance += self._get_terrain_hit_bonus(actor) - self._get_terrain_hit_bonus(
            target
        )

        # 命中率を [0.0, 100.0] にクランプ
        hit_chance = max(0.0, min(100.0, hit_chance))

        return hit_chance, distance_from_optimal, attack_sector

    def _consume_attack_resources(
        self, weapon: Weapon, weapon_state: dict, resources: dict
    ) -> dict | None:
        """攻撃実行時のリソースを消費する.

        MELEE 武器は弾薬・EN 消費がゼロのためスキップする (Phase C)。

        Returns:
            EN を消費した場合は攻撃ログの `details` に載せる EN 残量。
            消費しなかった場合は None。
        """
        is_melee_weapon = getattr(
            weapon, "weapon_type", "RANGED"
        ) == "MELEE" or getattr(weapon, "is_melee", False)

        if not is_melee_weapon:
            # 弾数を消費
            if weapon.max_ammo is not None and weapon.max_ammo > 0:
                if weapon_state["current_ammo"] is not None:
                    weapon_state["current_ammo"] -= 1

            # ENを消費
            if weapon.en_cost > 0:
                resources["current_en"] -= weapon.en_cost

        # クールダウンを設定（MELEE武器でも適用）
        cooldown = getattr(weapon, "cooldown_sec", 0.0)
        if cooldown > 0.0:
            weapon_state["cooldown_remaining_sec"] = cooldown

        if not is_melee_weapon and weapon.en_cost > 0:
            return en_log_details(resources["current_en"])
        return None

    def _log_attack_wait(
        self,
        actor: MobileSuit,
        weapon: Weapon,
        weapon_state: dict,
        failure_reason: str,
        snapshot: Vector3,
    ) -> None:
        """攻撃リソース不足時の待機ログを追記する."""
        details: dict | None = None
        blocked_reason: BlockedReason | None = None
        actor_name = self._format_actor_name(actor)  # type: ignore[attr-defined]
        weapon_display = f"[{weapon.name}]" if weapon.name else "[格闘]"
        if "弾切れ" in failure_reason:
            wait_message = f"{actor_name}は{weapon_display}の弾薬が尽き、攻撃手段がない"
            blocked_reason = BlockedReason.OUT_OF_AMMO
        elif "EN不足" in failure_reason:
            wait_message = f"{actor_name}はENが枯渇し、{weapon_display}を使えず待機中"
            details = {"reason_code": EN_SHORTAGE_REASON_CODE}
            blocked_reason = BlockedReason.EN_SHORTAGE
        elif "クールダウン" in failure_reason:
            remaining_sec = weapon_state.get("cooldown_remaining_sec", 0.0)
            wait_message = f"{actor_name}は{weapon_display}の冷却を待ちながら（残り{remaining_sec:.1f}s）、やむなく待機"
            blocked_reason = BlockedReason.COOLDOWN
        else:
            wait_message = f"{actor_name}は{failure_reason}のため攻撃できない（待機）"
        self.logs.append(  # type: ignore[attr-defined]
            BattleLog(
                timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                actor_id=actor.id,
                action_type="WAIT",
                message=wait_message,
                position_snapshot=snapshot,
                details=details,
                diagnosis=(
                    blocked_attack_diagnosis(blocked_reason) if blocked_reason else None
                ),
                velocity_snapshot=Vector3.from_numpy(
                    self.unit_resources[actor.id_str]["velocity_vec"]  # type: ignore[attr-defined]
                ),  # type: ignore[attr-defined]
            )
        )

    def _process_attack(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        distance: float,
        pos_actor: np.ndarray,
        weapon: Weapon | None = None,
    ) -> bool:
        """攻撃処理を実行する.

        Returns:
            命中判定まで進んだ場合と、鍔迫り合いになった場合 True。武器が無い場合と、
            射撃弧・LOS・リソース不足で攻撃しなかった場合は False。
        """
        if weapon is None:
            weapon = actor.get_active_weapon()
        if not weapon:
            return False

        snapshot = Vector3.from_numpy(pos_actor)
        unit_id = actor.id_str

        # --- Phase 6-1: fire_arc_deg ゲートチェック ---
        if self._is_fire_arc_blocked(actor, target, weapon, pos_actor, snapshot):  # type: ignore[attr-defined]
            return False
        resources = self.unit_resources[unit_id]  # type: ignore[attr-defined]

        # LOS チェック（格闘武器はスキップ、障害物がある場合のみ）
        if self._is_los_blocked(actor, target, weapon, pos_actor, snapshot):  # type: ignore[attr-defined]
            return False

        # リソース状態を取得または初期化
        weapon_state = self._get_or_init_weapon_state(weapon, resources)

        # リソースチェック
        can_attack, failure_reason = self._check_attack_resources(
            weapon, weapon_state, resources
        )

        if not can_attack:
            self._log_attack_wait(actor, weapon, weapon_state, failure_reason, snapshot)
            return False

        if self._try_melee_clash(actor, target, weapon, distance):  # type: ignore[attr-defined]
            return True

        step_plan = self._plan_evasive_step(target, actor)  # type: ignore[attr-defined]

        # 命中率計算
        hit_chance, distance_from_optimal, attack_sector = self._calculate_hit_chance(
            actor, target, weapon, distance
        )
        step_multiplier = step_hit_multiplier(
            step_plan,
            is_kiting=self._is_kiting(target),  # type: ignore[attr-defined]
        )
        hit_chance *= step_multiplier

        # スキルボーナスを個別に計算（スキル発動判定のため）
        skill_bonus = (
            self._skill_hit_bonus(actor, target, weapon, distance) * step_multiplier
        )

        # ダイスロール（ロール値を保持してスキル発動判定に使用）
        roll = random.uniform(0, 100)
        is_hit = roll <= hit_chance

        # 敗因集計で使うため、ミノフスキーの補正が掛かった攻撃だけ倍率をログに残す。
        minovsky_multiplier = self._get_minovsky_hit_multiplier(weapon, distance)
        minovsky_hit_multiplier = (
            round(minovsky_multiplier, 3) if minovsky_multiplier < 1.0 else None
        )

        optimal_hit_chance, _, _ = self._estimate_hit_chance(
            actor, target, weapon, weapon.optimal_range
        )
        diagnosis = attack_diagnosis(
            weapon,
            distance,
            hit_chance,
            optimal_hit_chance * step_multiplier,
            minovsky_multiplier,
            self._get_environment_hit_multiplier(weapon, distance),
        )

        # スキル発動判定: スキルボーナスがあり、それが命中/回避の結果を変えた場合
        # hit_chance はクランプ済みのため、スキルなし命中率も [0, 100] にクランプして近似
        skill_activated = False
        if skill_bonus != 0.0:
            hit_chance_without_skill = max(0.0, min(100.0, hit_chance - skill_bonus))
            would_have_hit_without_skill = roll <= hit_chance_without_skill
            skill_activated = is_hit != would_have_hit_without_skill

        # 距離による状況メッセージ（命中/ミスのコンテキストとして使用）
        is_optimal_distance = distance_from_optimal < 50
        is_bad_distance = distance_from_optimal > 200

        actor_name = self._format_actor_name(actor)  # type: ignore[attr-defined]
        weapon_display = f"[{weapon.name}]" if weapon.name else "[格闘]"
        log_base = f"{actor_name}が{weapon_display}で攻撃！ (命中: {int(hit_chance)}%)"

        # リソース消費
        log_details = self._apply_shot_suppression(  # type: ignore[attr-defined]
            actor,
            target,
            weapon,
            is_hit,
            self._consume_attack_resources(weapon, weapon_state, resources),
        )

        if step_plan is not None:
            log_details = {
                **(log_details or {}),
                "step_hit_multiplier": round(step_multiplier, 3),
            }

        # 攻撃時のセリフ生成
        attack_chatter = self._generate_chatter(actor, "attack")  # type: ignore[attr-defined]

        hp_before = target.current_hp
        if is_hit:
            self._process_hit(
                actor,
                target,
                weapon,
                log_base,
                snapshot,
                attack_chatter,
                is_optimal_distance,
                skill_activated,
                attack_sector=attack_sector,
                distance=distance,
                log_details=log_details,
                minovsky_hit_multiplier=minovsky_hit_multiplier,
                diagnosis=diagnosis,
            )
        else:
            self._process_miss(
                actor,
                target,
                weapon,
                log_base,
                snapshot,
                attack_chatter,
                is_bad_distance,
                skill_activated,
                log_details=log_details,
                minovsky_hit_multiplier=minovsky_hit_multiplier,
                diagnosis=diagnosis,
            )
        self._log_suppression_start(actor, target)  # type: ignore[attr-defined]
        self._roll_firing_exposure(actor, target, weapon)  # type: ignore[attr-defined]
        # 格闘コンボと LUK による完全回避を含めるため、HP の差をダメージとする。
        self._record_attack_exchange(
            actor, target, hp_before - max(0, target.current_hp)
        )
        self._start_evasive_step(target, actor, step_plan)  # type: ignore[attr-defined]
        return True

    def _long_range_aim_bonus(
        self, actor: MobileSuit, weapon: Weapon, distance: float
    ) -> float:
        """スキル「長距離照準」が命中率に足す値 (%) を返す.

        最適距離より遠い側の命中低下だけを軽くする。近い側に効かせると、
        狙撃の弱みである懐の弱さが消える。
        """
        level = self.player_skills.get("long_range_aim", 0)  # type: ignore[attr-defined]
        overshoot = distance - weapon.optimal_range
        if level <= 0 or overshoot <= 0 or is_melee_weapon(weapon):
            return 0.0
        stats = self.unit_pilot_stats.get(actor.id_str, PilotStats())  # type: ignore[attr-defined]
        stat_reduction = distance_penalty_reduction(stats.sht)
        skill_reduction = min(
            level * LONG_RANGE_AIM_REDUCTION_PER_LEVEL,
            MAX_DISTANCE_PENALTY_REDUCTION - stat_reduction,
        )
        return overshoot * weapon.decay_rate * skill_reduction

    def _skill_hit_bonus(
        self, actor: MobileSuit, target: MobileSuit, weapon: Weapon, distance: float
    ) -> float:
        """命中率に入っているスキルの補正 (%) を返す. スキルが判定を変えたかの判定に使う."""
        skill_bonus = 0.0
        if actor.side == "PLAYER":
            accuracy_skill_level = self.player_skills.get("accuracy_up", 0)  # type: ignore[attr-defined]
            skill_bonus += accuracy_skill_level * 2.0
            skill_bonus += self._long_range_aim_bonus(actor, weapon, distance)
        if target.side == "PLAYER":
            evasion_skill_level = self.player_skills.get("evasion_up", 0)  # type: ignore[attr-defined]
            skill_bonus -= evasion_skill_level * 2.0
        return skill_bonus

    def _record_attack_exchange(
        self, actor: MobileSuit, target: MobileSuit, damage: int
    ) -> None:
        """攻撃 1 回を両機の交戦記録に加え、最後に攻撃した・された時刻を更新する.

        ダメージを与えた側は、仕切り直しの後の射撃優先を終える。
        """
        actor_resources = self.unit_resources[actor.id_str]  # type: ignore[attr-defined]
        target_resources = self.unit_resources[target.id_str]  # type: ignore[attr-defined]
        record_attack(
            actor_resources.get("engagement"),
            target_resources.get("engagement"),
            actor.id_str,
            target.id_str,
            damage,
            self.elapsed_time,  # type: ignore[attr-defined]
        )
        actor_resources["last_attack_exchange_at"] = self.elapsed_time  # type: ignore[attr-defined]
        # 支援ターゲット選択が「誰が誰を攻撃したか」を攻撃の記録から引くための値
        actor_resources["last_attack_target_id"] = target.id_str
        actor_resources["last_attack_target_at"] = self.elapsed_time  # type: ignore[attr-defined]
        target_resources["last_attack_exchange_at"] = self.elapsed_time  # type: ignore[attr-defined]
        if damage > 0:
            actor_resources["ranged_preference_until"] = 0.0

    def _is_fire_arc_blocked(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: Weapon,
        pos_actor: np.ndarray,
        snapshot: Vector3,
    ) -> bool:
        """射撃弧制限ゲートチェック. 弧外なら True を返してログを記録する."""
        # MELEE 武器は全方位攻撃可能なので弧制限ゲートをスキップする
        is_melee_weapon = getattr(
            weapon, "weapon_type", "RANGED"
        ) == "MELEE" or getattr(weapon, "is_melee", False)
        if is_melee_weapon:
            return False
        unit_id = actor.id_str
        pos_target = target.position.to_numpy()
        target_dir_deg = math.degrees(
            math.atan2(
                float(pos_target[2] - pos_actor[2]),
                float(pos_target[0] - pos_actor[0]),
            )
        )
        body_heading = self.unit_resources[unit_id].get("body_heading_deg", 0.0)  # type: ignore[attr-defined]
        raw_diff = target_dir_deg - body_heading
        angle_to_tgt = abs(((raw_diff + 180) % 360) - 180)
        effective_fire_arc = getattr(weapon, "fire_arc_deg", DEFAULT_FIRE_ARC_DEG)
        if angle_to_tgt <= effective_fire_arc:
            return False
        # 弧外: 攻撃をスキップして旋回を継続する
        actor_name = self._format_actor_name(actor)  # type: ignore[attr-defined]
        weapon_display = f"[{weapon.name}]" if weapon.name else "[武装]"
        self.logs.append(  # type: ignore[attr-defined]
            BattleLog(
                timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                actor_id=actor.id,
                action_type="TURNING_TO_TARGET",
                target_id=target.id,
                message=(
                    f"{actor_name}の{weapon_display}は射撃弧外"
                    f"（角度差:{angle_to_tgt:.1f}° > 弧:{effective_fire_arc:.1f}°）"
                    f"のため旋回中"
                ),
                position_snapshot=snapshot,
                heading=self.unit_resources[unit_id].get("body_heading_deg"),  # type: ignore[attr-defined]
                velocity_snapshot=Vector3.from_numpy(
                    self.unit_resources[actor.id_str]["velocity_vec"]  # type: ignore[attr-defined]
                ),  # type: ignore[attr-defined]
            )
        )
        return True

    def _is_los_blocked(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: Weapon,
        pos_actor: np.ndarray,
        snapshot: Vector3,
    ) -> bool:
        """LOS（射線）チェック. 射線なしなら True を返してログを記録する."""
        is_melee = getattr(weapon, "is_melee", False)
        if is_melee or not self.obstacles:  # type: ignore[attr-defined]
            return False
        pos_target = target.position.to_numpy()
        if has_los(pos_actor, pos_target, self.obstacles):  # type: ignore[attr-defined]
            return False
        actor_name = self._format_actor_name(actor)  # type: ignore[attr-defined]
        weapon_display = f"[{weapon.name}]" if weapon.name else "[武装]"
        self.logs.append(  # type: ignore[attr-defined]
            BattleLog(
                timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                actor_id=actor.id,
                action_type="ATTACK_BLOCKED_LOS",
                target_id=target.id,
                message=(
                    f"{actor_name}の{weapon_display}は障害物に遮られ、"
                    f"{target.name}への射線が確保できない"
                ),
                position_snapshot=snapshot,
                velocity_snapshot=Vector3.from_numpy(
                    self.unit_resources[actor.id_str]["velocity_vec"]  # type: ignore[attr-defined]
                ),  # type: ignore[attr-defined]
                diagnosis=blocked_attack_diagnosis(BlockedReason.LOS_BLOCKED),
            )
        )
        return True

    def _process_hit(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: Weapon,
        log_base: str,
        snapshot: Vector3,
        attack_chatter: str | None = None,
        is_optimal_distance: bool = False,
        skill_activated: bool = False,
        attack_sector: str = "FRONT_SIDE",
        distance: float = 0.0,
        log_details: dict | None = None,
        minovsky_hit_multiplier: float | None = None,
        diagnosis: dict | None = None,
    ) -> None:
        """命中時の処理.

        `log_details`（EN 残量・相手の制圧値）は ATTACK / MISS ログの `details` にそのまま載せる。
        `minovsky_hit_multiplier` と `diagnosis` は、配信用ログに入れない項目として ATTACK / MISS ログに載せる。
        """
        # 命中部位決定 (Issue #505 Phase 4): 命中判定とダメージ計算の間のフック
        hit_part = determine_hit_part(actor, target, weapon, attack_sector, distance)

        base_damage, _log_msg, is_crit = self._calculate_hit_base_damage(
            actor, target, weapon, log_base, attack_sector=attack_sector
        )
        base_damage, resistance_msg = self._apply_hit_damage_modifiers(
            actor, target, weapon, base_damage
        )

        # パイロットステータス補正: ダメージ乱数変動・LUK 完全回避 (Phase E-2: 全ユニット対応)
        _attacker_stats = self.unit_pilot_stats.get(actor.id_str, PilotStats())  # type: ignore[attr-defined]
        _defender_stats = self.unit_pilot_stats.get(target.id_str, PilotStats())  # type: ignore[attr-defined]
        attacker_tou = _attacker_stats.tou
        attacker_luk = _attacker_stats.luk
        defender_dex = 0  # DEX は廃止（Phase E-1: SHT/MEL に置換）
        defender_tou = _defender_stats.tou
        defender_luk = _defender_stats.luk

        final_damage, perfect_evade = calculate_damage_variance(
            base_damage,
            attacker_luk=attacker_luk,
            attacker_tou=attacker_tou,
            defender_dex=defender_dex,
            defender_tou=defender_tou,
            defender_luk=defender_luk,
        )

        # 完全回避（LUK 発動）
        if perfect_evade:
            # 被弾時のセリフ生成
            hit_chatter = self._generate_chatter(target, "hit")  # type: ignore[attr-defined]
            self.logs.append(  # type: ignore[attr-defined]
                BattleLog(
                    timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                    actor_id=actor.id,
                    action_type="MISS",
                    target_id=target.id,
                    damage=0,
                    message=f"{log_base} -> 直撃コース！ しかし{target.name}は信じられない反射神経で紙一重の回避！ ★ [LUK]の奇跡が働いた！",
                    position_snapshot=snapshot,
                    **self._chatter_fields(  # type: ignore[attr-defined]
                        (actor, attack_chatter), (target, hit_chatter)
                    ),
                    heading=self.unit_resources[actor.id_str].get("body_heading_deg"),  # type: ignore[attr-defined]
                    velocity_snapshot=Vector3.from_numpy(
                        self.unit_resources[actor.id_str]["velocity_vec"]  # type: ignore[attr-defined]
                    ),  # type: ignore[attr-defined]
                    weapon_name=weapon.name if weapon else None,
                    weapon_id=weapon.id if weapon else None,
                    details=log_details,
                    minovsky_hit_multiplier=minovsky_hit_multiplier,
                    diagnosis=diagnosis,
                )
            )
            return

        target.current_hp -= final_damage

        # 部位別ダメージ適用 (Issue #503 Phase 2): 全体HPとは別に並行して管理する。
        # 破壊済み判定・戦闘終了条件は引き続き target.current_hp を正とするため
        # (既存バトルバランスへの回帰を避ける)、部位HPが0になっても撃破処理は行わない。
        if hit_part is not None:
            part = target.parts[hit_part]
            new_part_hp = max(0, part.current_hp - final_damage)
            target.parts = {
                **target.parts,
                hit_part: PartState(
                    max_hp=part.max_hp,
                    current_hp=new_part_hp,
                    armor=part.armor,
                    destroyed=new_part_hp <= 0,
                ),
            }

        # 被弾時のセリフ生成
        hit_chatter = self._generate_chatter(target, "hit")  # type: ignore[attr-defined]

        # 命中状況テキスト
        if is_crit:
            hit_text = " -> ★★ クリティカルヒット！！"
        elif is_optimal_distance:
            hit_text = " -> 最適射程でクリーンヒット！"
        else:
            hit_text = " -> 命中！"

        # ダメージ表現（HP割合ベース）
        damage_desc = self._get_damage_description(final_damage, target)  # type: ignore[attr-defined]
        # HP残量コメント
        hp_comment = self._get_hp_status_comment(target)  # type: ignore[attr-defined]

        # 装甲軽減メッセージ
        if resistance_msg:
            if resistance_msg.endswith("、"):
                # 低軽減: 装甲メッセージの後にダメージ表現を追加
                damage_message = f"{resistance_msg}{target.name}に{final_damage}ダメージ！（{damage_desc}）{hp_comment}"
            else:
                # 高軽減: 装甲メッセージ自体にダメージの深刻度が含まれている
                damage_message = f"{resistance_msg} {target.name}に{final_damage}ダメージ！{hp_comment}"
        elif is_crit:
            # クリティカルヒット: 弱点を捉えた強調表現を追加
            damage_message = f" 弱点を的確に捉え、{target.name}に{final_damage}ダメージ！（{damage_desc}）{hp_comment}"
        else:
            damage_message = (
                f" {target.name}に{final_damage}ダメージ！（{damage_desc}）{hp_comment}"
            )

        weapon_slot_role = (
            get_weapon_slot_role_for_weapon(actor.weapons, weapon.id)
            if weapon
            else None
        )

        self.logs.append(  # type: ignore[attr-defined]
            BattleLog(
                timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                actor_id=actor.id,
                action_type="ATTACK",
                target_id=target.id,
                damage=final_damage,
                target_max_hp=target.max_hp,
                message=f"{log_base}{hit_text}{damage_message}",
                position_snapshot=snapshot,
                weapon_name=weapon.name if weapon else None,
                weapon_id=weapon.id if weapon else None,
                is_crit=is_crit,
                **self._chatter_fields((actor, attack_chatter), (target, hit_chatter)),  # type: ignore[attr-defined]
                skill_activated=True if skill_activated else None,
                heading=self.unit_resources[actor.id_str].get("body_heading_deg"),  # type: ignore[attr-defined]
                attack_sector=attack_sector,
                hit_part=hit_part,
                weapon_slot_role=weapon_slot_role,
                velocity_snapshot=Vector3.from_numpy(
                    self.unit_resources[actor.id_str]["velocity_vec"]  # type: ignore[attr-defined]
                ),  # type: ignore[attr-defined]
                details=log_details,
                minovsky_hit_multiplier=minovsky_hit_multiplier,
                diagnosis=diagnosis,
            )
        )

        if target.current_hp <= 0:
            self._process_destruction(target)
            return

        # 格闘コンボシステム (Phase C — MELEE 武器のみ適用)
        is_melee_weapon = getattr(
            weapon, "weapon_type", "RANGED"
        ) == "MELEE" or getattr(weapon, "is_melee", False)
        if is_melee_weapon:
            self._process_melee_combo(
                actor,
                target,
                weapon,
                base_damage,
                snapshot,
                attack_chatter,
                hit_part=hit_part,
                weapon_slot_role=weapon_slot_role,
            )

    def _process_melee_combo(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: Weapon,
        base_damage: int,
        snapshot: Vector3,
        attack_chatter: str | None = None,
        hit_part: str | None = None,
        weapon_slot_role: str | None = None,
    ) -> None:
        """格闘コンボシステム: 命中時に確率的にコンボ（連続ヒット）が発生する (Phase C).

        コンボ計算:
            n 連目の発生確率 = COMBO_BASE_CHANCE × COMBO_CHAIN_DECAY^(n-1)
            例: 1連目 30%、2連目 15%、3連目 7.5%

        Args:
            actor: 攻撃ユニット
            target: 攻撃対象
            weapon: 格闘武器
            base_damage: 最初の命中で計算されたベースダメージ
            snapshot: 攻撃時点の座標スナップショット
            attack_chatter: 攻撃時のセリフ
            hit_part: 起点となった `_process_hit` の命中部位 (Issue #504)。
                コンボの追撃は部位再判定を行わず、最初のヒットと同じ部位への
                連続ヒットとして記録する
            weapon_slot_role: 起点となった `_process_hit` で算出済みの
                武器スロット部位ロール (Issue #504)
        """
        combo_count = 0
        combo_total_damage = 0
        combo_chance = COMBO_BASE_CHANCE

        for _ in range(COMBO_MAX_CHAIN):
            if random.random() > combo_chance:
                break
            if target.current_hp <= 0:
                break

            combo_count += 1
            combo_damage = int(base_damage * COMBO_DAMAGE_MULTIPLIER)
            combo_total_damage += combo_damage
            target.current_hp -= combo_damage

            if target.current_hp <= 0:
                target.current_hp = 0

            # コンボ継続確率を減衰
            combo_chance *= COMBO_CHAIN_DECAY

        if combo_count > 0:
            combo_message = f"{combo_count}Combo {combo_total_damage}ダメージ!!"
            self.logs.append(  # type: ignore[attr-defined]
                BattleLog(
                    timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                    actor_id=actor.id,
                    action_type="MELEE_COMBO",
                    target_id=target.id,
                    damage=combo_total_damage,
                    target_max_hp=target.max_hp,
                    message=(
                        f"{self._format_actor_name(actor)} の格闘コンボ！"  # type: ignore[attr-defined]
                        f" {combo_message}"
                    ),
                    position_snapshot=snapshot,
                    weapon_name=weapon.name if weapon else None,
                    weapon_id=weapon.id if weapon else None,
                    **self._chatter_fields((actor, attack_chatter)),  # type: ignore[attr-defined]
                    combo_count=combo_count,
                    combo_message=combo_message,
                    hit_part=hit_part,
                    weapon_slot_role=weapon_slot_role,
                    velocity_snapshot=Vector3.from_numpy(
                        self.unit_resources[actor.id_str]["velocity_vec"]  # type: ignore[attr-defined]
                    ),  # type: ignore[attr-defined]
                )
            )

            if target.current_hp <= 0:
                self._process_destruction(target)

    def _calculate_hit_base_damage(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: Weapon,
        log_base: str,
        attack_sector: str = "FRONT_SIDE",
    ) -> tuple[int, str, bool]:
        """命中時の基礎ダメージとログメッセージ、クリティカル判定を算出する."""
        base_crit_rate = 0.05

        if actor.side == "PLAYER":
            crit_skill_level = self.player_skills.get("crit_rate_up", 0)  # type: ignore[attr-defined]
            base_crit_rate += (crit_skill_level * 1.0) / 100.0  # +1% / Lv

        # パイロットステータス補正 (Phase E-2: 全ユニット対応)
        _attacker_stats = self.unit_pilot_stats.get(actor.id_str, PilotStats())  # type: ignore[attr-defined]
        _defender_stats = self.unit_pilot_stats.get(target.id_str, PilotStats())  # type: ignore[attr-defined]
        attacker_int = _attacker_stats.intel
        defender_tou_crit = _defender_stats.tou
        adjusted_crit_rate = calculate_critical_chance(
            base_crit_rate,
            attacker_int=attacker_int,
            defender_tou=defender_tou_crit,
        )

        is_crit = random.random() < adjusted_crit_rate
        if not is_crit:
            # シグモイドダメージ計算式 (Phase E-1)
            # キャッシュされた攻撃補正率・防御軽減率を参照する
            resources_actor = self.unit_resources.get(actor.id_str, {})  # type: ignore[attr-defined]
            is_melee_weapon = getattr(
                weapon, "weapon_type", "RANGED"
            ) == "MELEE" or getattr(weapon, "is_melee", False)
            attack_bonus = (
                resources_actor.get("cached_melee_attack_bonus", 0.0)
                if is_melee_weapon
                else resources_actor.get("cached_ranged_attack_bonus", 0.0)
            )
            resources_target = self.unit_resources.get(target.id_str, {})  # type: ignore[attr-defined]
            defense_reduction = resources_target.get("cached_defense_reduction", 0.0)
            base_damage = max(
                1,
                int(weapon.power * (1.0 + attack_bonus) * (1.0 - defense_reduction)),
            )
            # セクタダメージ補正 (Phase E-3) — クリティカル時は適用しない
            base_damage = max(
                1, int(base_damage * SECTOR_DAMAGE_MODIFIERS[attack_sector])
            )
            return base_damage, f"{log_base} -> 命中！", False
        # クリティカルヒット: 防御軽減率・セクタ補正を無視（現行仕様維持）
        return int(weapon.power * 1.2), f"{log_base} -> クリティカルヒット！！", True

    def _apply_hit_damage_modifiers(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: Weapon,
        base_damage: int,
    ) -> tuple[int, str]:
        """命中ダメージへスキル・適性・耐性補正を適用する.

        MELEE 武器は耐性計算をバイパスする（属性なし物理として扱う）(Phase C)。
        """
        if actor.side == "PLAYER":
            damage_skill_level = self.player_skills.get("damage_up", 0)  # type: ignore[attr-defined]
            damage_multiplier = 1.0 + (damage_skill_level * 3.0) / 100.0  # +3% / Lv
            base_damage = int(base_damage * damage_multiplier)

        is_melee = getattr(weapon, "weapon_type", "RANGED") == "MELEE" or getattr(
            weapon, "is_melee", False
        )
        aptitude = (
            getattr(actor, "melee_aptitude", 1.0)
            if is_melee
            else getattr(actor, "shooting_aptitude", 1.0)
        )
        base_damage = int(base_damage * aptitude)

        resistance_msg = ""

        # MELEE武器は耐性無視（属性なし物理として扱う）
        if is_melee:
            return base_damage, resistance_msg

        weapon_type = getattr(weapon, "type", "PHYSICAL")
        if weapon_type == "BEAM":
            resistance = getattr(target, "beam_resistance", 0.0)
            if resistance > 0:
                base_damage = int(base_damage * (1.0 - resistance))
                if resistance >= 0.20:
                    resistance_msg = f" しかし{target.name}の強固なビーム吸収コーティングが衝撃を受け止め、ダメージは軽微に！"
                else:
                    resistance_msg = f" {target.name}のビーム吸収コーティングをわずかに弾きながらも、"
        elif weapon_type == "PHYSICAL":
            resistance = getattr(target, "physical_resistance", 0.0)
            if resistance > 0:
                base_damage = int(base_damage * (1.0 - resistance))
                if resistance >= 0.20:
                    resistance_msg = f" しかし{target.name}の強固な対実弾装甲が衝撃を受け止め、ダメージは軽微に！"
                else:
                    resistance_msg = (
                        f" {target.name}の対実弾装甲をわずかに弾きながらも、"
                    )

        return base_damage, resistance_msg

    def _build_combat_multiplier_cache(self) -> None:
        """全ユニットの攻撃・防御補正率を事前計算して unit_resources にキャッシュする (Phase E-1).

        シグモイド計算（exp() 呼び出し）はステータスが戦闘中に変わらないため、
        シミュレーション開始時に一括計算する。攻撃判定ごとの exp() 呼び出しをゼロにする。

        キャッシュされるキー:
            cached_ranged_attack_bonus: 射撃攻撃力補正率（0.0〜MAX_ATTACK_BONUS）
            cached_melee_attack_bonus:  格闘攻撃力補正率（0.0〜MAX_ATTACK_BONUS）
            cached_defense_reduction:   防御軽減率（0.0〜MAX_DEFENSE_REDUCTION）
        """
        unit_pilot_stats: dict[str, PilotStats] = getattr(self, "unit_pilot_stats", {})  # type: ignore[attr-defined]
        unit_resources: dict = self.unit_resources  # type: ignore[attr-defined]
        units = self.units  # type: ignore[attr-defined]

        for unit in units:
            uid = unit.id_str
            pilot = unit_pilot_stats.get(uid, PilotStats())

            # 射撃攻撃補正率: MS射撃適性スコア + パイロット SHT
            ranged_atk = _shooting_aptitude_score(unit) + pilot.sht
            # 格闘攻撃補正率: MS格闘適性スコア + パイロット MEL
            melee_atk = _melee_aptitude_score(unit) + pilot.mel
            # 防御軽減率: MS装甲 + パイロット TOU
            total_def = float(getattr(unit, "armor", 0)) + float(pilot.tou)

            unit_resources[uid]["cached_ranged_attack_bonus"] = _sigmoid_attack(
                ranged_atk
            )
            unit_resources[uid]["cached_melee_attack_bonus"] = _sigmoid_attack(
                melee_atk
            )
            unit_resources[uid]["cached_defense_reduction"] = _sigmoid_defense(
                total_def
            )

    def _process_miss(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: Weapon,
        log_base: str,
        snapshot: Vector3,
        attack_chatter: str | None = None,
        is_bad_distance: bool = False,
        skill_activated: bool = False,
        log_details: dict | None = None,
        minovsky_hit_multiplier: float | None = None,
        diagnosis: dict | None = None,
    ) -> None:
        """ミス時の処理.

        `log_details`（EN 残量・相手の制圧値）は MISS ログの `details` にそのまま載せる。
        `minovsky_hit_multiplier` と `diagnosis` は、配信用ログに入れない項目として MISS ログに載せる。
        """
        # ミス時のセリフ生成
        miss_chatter = self._generate_chatter(actor, "miss")  # type: ignore[attr-defined]

        if is_bad_distance:
            miss_text = f" -> 距離が合わず、{target.name}に回避された！"
        else:
            miss_text = f" -> {target.name}に回避された！"

        self.logs.append(  # type: ignore[attr-defined]
            BattleLog(
                timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                actor_id=actor.id,
                action_type="MISS",
                target_id=target.id,
                message=f"{log_base}{miss_text}",
                position_snapshot=snapshot,
                **self._chatter_fields((actor, attack_chatter or miss_chatter)),  # type: ignore[attr-defined]
                skill_activated=True if skill_activated else None,
                heading=self.unit_resources[actor.id_str].get("body_heading_deg"),  # type: ignore[attr-defined]
                velocity_snapshot=Vector3.from_numpy(
                    self.unit_resources[actor.id_str]["velocity_vec"]  # type: ignore[attr-defined]
                ),  # type: ignore[attr-defined]
                weapon_name=weapon.name if weapon else None,
                weapon_id=weapon.id if weapon else None,
                details=log_details,
                minovsky_hit_multiplier=minovsky_hit_multiplier,
                diagnosis=diagnosis,
            )
        )

    def _process_destruction(self, target: MobileSuit) -> None:
        """撃破時の処理."""
        target.current_hp = 0

        # ステータスを DESTROYED に更新 (Phase 3-3)
        target_id = target.id_str
        self.unit_resources[target_id]["status"] = "DESTROYED"  # type: ignore[attr-defined]

        # 撃破時のセリフ生成
        destroyed_chatter = self._generate_chatter(target, "destroyed")  # type: ignore[attr-defined]

        # エース撃破時の特別メッセージ
        ace_msg = ""
        if getattr(target, "is_ace", False):
            ace_msg = (
                f" ★【エース撃破】{getattr(target, 'pilot_name', 'Unknown')}を撃破！"
            )

        self.logs.append(  # type: ignore[attr-defined]
            BattleLog(
                timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                actor_id=target.id,
                action_type="DESTROYED",
                message=f"{self._format_actor_name(target)} は爆散した...{ace_msg}",  # type: ignore[attr-defined]
                position_snapshot=target.position,
                **self._chatter_fields((target, destroyed_chatter)),  # type: ignore[attr-defined]
            )
        )
        self._check_objective_complete()  # type: ignore[attr-defined]
