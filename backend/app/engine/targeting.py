# backend/app/engine/targeting.py
"""索敵・ターゲット選択・武器選択処理のミックスイン."""

import random
from typing import TYPE_CHECKING

import numpy as np

from app.engine.battle_utils import boosted_sensor_range, is_melee_weapon
from app.engine.calculator import PilotStats, calculate_weapon_switch_lock_sec
from app.engine.combat import has_los
from app.engine.constants import (
    DEFAULT_WEAPON_SWITCH_POLICY,
    DETECTION_FALLOFF_EXPONENT,
    MINOVSKY_DENSE_LOG_THRESHOLD,
    MINOVSKY_FALLOFF_EXPONENT_BONUS,
    MINOVSKY_SENSOR_RANGE_REDUCTION,
    PRIORITY_TARGET_SCORE_BONUS,
    SUPPORT_THREAT_WINDOW_SEC,
    TACTICS_PRIORITY_PROTECT,
    TACTICS_PRIORITY_SUPPORT,
    UNIT_ROLE_WITHDRAW,
    WEAPON_SWITCH_BALANCED_SCORE_MARGIN,
    WEAPON_SWITCH_LOCK_BASE_SEC,
    WEAPON_SWITCH_POLICY_AGGRESSIVE,
    WEAPON_SWITCH_POLICY_NEVER,
    WEAPON_SWITCH_POLICY_RACK_ONLY,
)
from app.engine.engagement_style import melee_weapon_score_bias, tactics_range
from app.engine.environment import EnvironmentProfile
from app.engine.spatial_grid import UnitSpatialGrid
from app.models.models import BattleLog, MobileSuit, Weapon

if TYPE_CHECKING:
    pass

# ターゲット選択ファジィ推論: 距離の最大値 (m)
_TARGET_SELECTION_MAX_DIST = 3000.0
# 武器選択ファジィ推論: 距離の最大値 (m)
_WEAPON_SELECTION_MAX_DIST = 3000.0
# 武器選択ファジィ推論: 最適距離比の最大値。メンバーシップ関数の上端と揃える。
_WEAPON_SELECTION_MAX_RANGE_RATIO = 3.0


class TargetingMixin:
    """索敵・ターゲット選択・武器選択処理のミックスイン."""

    # BattleSimulator が提供するインスタンス属性 (mypy 向け型宣言のみ; 実体は simulation.py)
    units: list[MobileSuit]
    team_detected_units: dict[str, set]
    detection_step_map: dict[str, dict[str, int]]
    _step_count: int
    _units_by_id: dict
    _unit_order_index: dict
    _fuzzy_target_cache: dict[str, tuple[int, MobileSuit | None]]
    _weapon_score_cache: dict[str, dict[str, float]]
    unit_pilot_stats: dict[str, PilotStats]
    minovsky_density: float
    environment_profile: EnvironmentProfile | None
    _attack_victims_cache: tuple[int, dict[str, str]] | None

    def _detection_phase(self) -> None:
        """索敵フェーズ: 各ユニットが索敵範囲内の敵を発見.

        全ユニット×敵全ユニットの総当たり（O(N^2)）を避けるため、グリッド分割
        （`UnitSpatialGrid`）で位置的に近い候補のみを新規索敵の対象とする
        （Issue #446）。ただし既に発見済みの敵は、索敵範囲外へ移動していても
        LOS 喪失判定のため引き続き距離に関わらず処理する（従来の挙動を維持）。
        """
        alive_units = [u for u in self.units if u.current_hp > 0]  # type: ignore[attr-defined]

        _, falloff_exponent = self._minovsky_detection_params()
        sensor_multiplier = self._sensor_range_multiplier()

        # グリッドのセルサイズは実際に索敵に使う最大有効範囲以上に設定する
        # （セル幅 >= 探索半径であれば、3x3x3近傍セルの走査だけで漏れなく候補を捕捉できる）
        max_effective_range = max(
            (boosted_sensor_range(u) * sensor_multiplier for u in alive_units),
            default=0.0,
        )
        grid = UnitSpatialGrid(alive_units, max_effective_range)

        self._expire_firing_exposures(alive_units)  # type: ignore[attr-defined]

        # 1) 既に発見済みの敵: 索敵範囲外に出ていてもLOS喪失チェックのため処理する
        if self.obstacles:  # type: ignore[attr-defined]
            self._drop_detections_without_team_los(alive_units)

        for unit in alive_units:
            if unit.team_id is None:
                continue
            pos_unit = unit.position.to_numpy()
            effective_sensor_range = boosted_sensor_range(unit) * sensor_multiplier
            team_detected = self.team_detected_units[unit.team_id]  # type: ignore[attr-defined]
            team_exposed = self.team_exposed_until[unit.team_id]  # type: ignore[attr-defined]

            # 2) 未発見の敵: グリッドで絞り込んだ近傍候補のみ新規索敵判定を行う
            # 露見しているだけの敵も判定する。見つければ時間で切れなくなる。
            for target in grid.neighbors(pos_unit):
                if target.team_id == unit.team_id or (
                    target.id in team_detected and target.id not in team_exposed
                ):
                    continue
                self._process_single_detection(
                    unit, target, pos_unit, effective_sensor_range, falloff_exponent
                )

    def _drop_detections_without_team_los(self, alive_units: list[MobileSuit]) -> None:
        """チームの誰からも射線が通らない敵を、そのチームの発見済みから外す.

        発見済みはチームで共有する。そのため 1 機の射線だけで外すと、
        射線が通る味方まで敵を見失う。
        外した敵の座標は、そのチームの生存ユニット全員の最終座標に残す。
        """
        members_by_team: dict[str, list[MobileSuit]] = {}
        for unit in alive_units:
            if unit.team_id is not None:
                members_by_team.setdefault(unit.team_id, []).append(unit)

        for team_id, members in members_by_team.items():
            team_detected = self.team_detected_units[team_id]  # type: ignore[attr-defined]
            for target_id in list(team_detected):
                target = self._units_by_id.get(target_id)  # type: ignore[attr-defined]
                if target is None or target.current_hp <= 0:
                    continue
                pos_target = target.position.to_numpy()
                if any(
                    has_los(
                        member.position.to_numpy(),
                        pos_target,
                        self.obstacles,  # type: ignore[attr-defined]
                    )
                    for member in members
                ):
                    continue
                self._lose_contact(team_id, members, target)

    def _lose_contact(
        self, team_id: str, members: list[MobileSuit], target: MobileSuit
    ) -> None:
        """敵をチームの発見済みから外し、今の位置を `members` の最終既知座標に残す."""
        self.team_detected_units[team_id].discard(target.id)  # type: ignore[attr-defined]
        self.team_exposed_until[team_id].pop(target.id, None)  # type: ignore[attr-defined]
        for member in members:
            self.unit_resources[member.id_str]["last_known_enemy_position"][  # type: ignore[attr-defined]
                target.id_str
            ] = target.position.to_numpy().tolist()

    def _minovsky_detection_params(self) -> tuple[float, float]:
        """ミノフスキー濃度 m から (索敵範囲の倍率, 距離減衰指数) を返す.

        濃度 1.0 のとき、special_effects の MINOVSKY と同じ値になる。
        """
        m = self.minovsky_density
        sensor_multiplier = 1.0 - MINOVSKY_SENSOR_RANGE_REDUCTION * m
        falloff_exponent = (
            DETECTION_FALLOFF_EXPONENT + MINOVSKY_FALLOFF_EXPONENT_BONUS * m
        )
        return sensor_multiplier, falloff_exponent

    def _sensor_range_multiplier(self) -> float:
        """ミノフスキー濃度と環境タイプを合わせた、索敵範囲の倍率を返す."""
        multiplier, _ = self._minovsky_detection_params()
        if self.environment_profile is not None:
            multiplier *= self.environment_profile.sensor_range_multiplier
        return multiplier

    def _process_single_detection(
        self,
        unit: MobileSuit,
        target: MobileSuit,
        pos_unit: np.ndarray,
        effective_sensor_range: float,
        falloff_exponent: float,
    ) -> None:
        """未発見か、露見しているだけの単一ターゲットへの索敵判定を処理する."""
        assert unit.team_id is not None  # 呼び出し元で None チェック済み
        pos_target = target.position.to_numpy()
        distance = float(np.linalg.norm(pos_target - pos_unit))

        # 索敵範囲外なら終了
        if distance > effective_sensor_range:
            return

        # LOS チェック（障害物がある場合のみ）
        if self.obstacles and not has_los(  # type: ignore[attr-defined]
            pos_unit,
            pos_target,
            self.obstacles,  # type: ignore[attr-defined]
        ):
            return

        # 確率的索敵判定: P = max(0, 1 - (d / d_eff)^k)
        ratio = distance / effective_sensor_range
        detect_prob = max(0.0, 1.0 - ratio**falloff_exponent)
        if random.random() >= detect_prob:
            # 発見失敗（確率判定で見逃し）
            return

        # 露見していた敵は、すでに発見のログを出している。
        if self.team_exposed_until[unit.team_id].pop(target.id, None) is not None:  # type: ignore[attr-defined]
            return

        # 発見！
        self.team_detected_units[unit.team_id].add(target.id)  # type: ignore[attr-defined]
        self.detection_step_map[unit.team_id][target.id_str] = self._step_count  # type: ignore[attr-defined]

        # 発見ログを追加
        dist_label = self._get_distance_label(distance)  # type: ignore[attr-defined]
        actor_name = self._format_actor_name(unit)  # type: ignore[attr-defined]
        prob_pct = int(detect_prob * 100)
        if self.minovsky_density >= MINOVSKY_DENSE_LOG_THRESHOLD:
            detect_message = (
                f"{actor_name}が濃密なミノフスキー粒子の中、"
                f"{dist_label}に{target.name}の反応を捉えた！"
                f"（索敵確率 {prob_pct}%）"
            )
        else:
            detect_message = (
                f"{actor_name}が{dist_label}に{target.name}を発見！"
                f"（索敵確率 {prob_pct}%）"
            )
        self.logs.append(  # type: ignore[attr-defined]
            BattleLog(
                timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                actor_id=unit.id,
                action_type="DETECTION",
                target_id=target.id,
                message=detect_message,
                position_snapshot=unit.position,
            )
        )

    def _calculate_strategic_value(self, target: MobileSuit) -> float:
        """敵の戦略価値を計算する.

        Args:
            target: 評価対象の敵機体

        Returns:
            戦略価値スコア（高いほど価値が高い）
        """
        # 武器の平均威力を計算
        weapon_power_avg = 0.0
        if target.weapons:
            weapon_power_avg = sum(w.power for w in target.weapons) / len(
                target.weapons
            )

        # 戦略価値 = 最大HP + 平均武器威力
        # Note: パイロットレベルは将来的に実装予定
        strategic_value = target.max_hp + weapon_power_avg

        return strategic_value

    def _calculate_threat_level(self, actor: MobileSuit, target: MobileSuit) -> float:
        """敵の脅威度を計算する.

        Args:
            actor: 評価する自機
            target: 評価対象の敵機体

        Returns:
            脅威度スコア（高いほど脅威が高い）
        """
        # 敵の攻撃力を計算（武器威力の平均）
        attack_power = 0.0
        if target.weapons:
            attack_power = sum(w.power for w in target.weapons) / len(target.weapons)

        # 距離を計算
        pos_actor = actor.position.to_numpy()
        pos_target = target.position.to_numpy()
        distance = float(np.linalg.norm(pos_target - pos_actor))

        # 距離が0の場合は最小距離を設定（ゼロ除算回避）
        if distance < 1.0:
            distance = 1.0

        # 自機の現在HPが0の場合は最小HPを設定（ゼロ除算回避）
        current_hp = max(1.0, float(actor.current_hp))

        # 脅威度 = (敵の攻撃力 / 自機の現在HP) * (1000 / 距離)
        # 距離で1000を割ることで、距離が近いほど脅威度が高くなる
        threat_level = (attack_power / current_hp) * (1000.0 / distance)

        return threat_level

    def _calculate_attack_power(self, unit: MobileSuit) -> float:
        """ユニットの攻撃力を計算する（武器威力の最大値）.

        Args:
            unit: 評価対象のユニット

        Returns:
            攻撃力スコア（武器がない場合は0.0）
        """
        if not unit.weapons:
            return 0.0
        return float(max(w.power for w in unit.weapons))

    def _get_reaction_delay(self, actor: MobileSuit) -> int:
        """発見後に攻撃を開始するまでのリアクション遅延ステップ数を返す.

        将来の拡張ポイント:
        - パイロット熟練度（REF: 反射神経 / DEX: 器用さ）が高いほど遅延が短い
        - 認識中の敵 MS 数が多いほど遅延が増加（認知負荷モデル）

        Args:
            actor: 行動するユニット

        Returns:
            遅延ステップ数（1 ステップ = dt 秒、デフォルト 0.1s）
        """
        # --- 現時点: 固定値 1 ステップ ---
        base_delay: int = 1

        # --- 将来の実装例（コメントアウト） ---
        # # パイロット熟練度による短縮（REF ステータスを参照）
        # ref = self.player_pilot_stats.ref  # 0〜100
        # base_delay = max(1, 3 - ref // 40)  # REF 0-39: 3ステップ / 40-79: 2 / 80+: 1
        #
        # # 認識中の敵 MS 数が多いと遅延増加（認知負荷）
        # tracked_count = len(self.team_detected_units.get(actor.team_id, set()))
        # base_delay += max(0, (tracked_count - 3) // 2)  # 3機超えるごとに +1

        return base_delay

    def _get_detected_targets(self, actor: MobileSuit) -> list[MobileSuit] | None:
        """actorの所属チームが索敵済みの敵候補を返す（リアクション遅延チェック付き）.

        索敵フェーズ（`_detection_phase`）が絞り込んだ `team_detected_units` を
        そのまま候補ソースとして再利用し、`self.units` 全体（味方含む）を毎回
        走査する二重の総当たりを避ける（Issue #446）。候補の並び順は
        `self.units` 内での出現順（`_unit_order_index`）で揃え、従来の
        `[u for u in self.units if ...]` 走査順による同点時タイブレークと
        同じ結果になるようにする。

        Returns:
            actor.team_id が None の場合は None。候補が0件の場合は空リスト。
        """
        if actor.team_id is None:
            return None
        detection_steps = self.detection_step_map.get(actor.team_id, {})  # type: ignore[attr-defined]
        reaction_delay = self._get_reaction_delay(actor)
        detected_ids = sorted(
            self.team_detected_units[actor.team_id],  # type: ignore[attr-defined]
            key=lambda tid: self._unit_order_index.get(tid, -1),  # type: ignore[attr-defined]
        )
        detected_targets: list[MobileSuit] = []
        for target_id in detected_ids:
            target = self._units_by_id.get(target_id)  # type: ignore[attr-defined]
            if target is None or target.current_hp <= 0:
                continue
            # detection_step_map に未登録（テスト等で手動追加）の場合は即時ターゲット可能とみなす
            steps_since_detection = self._step_count - detection_steps.get(  # type: ignore[attr-defined]
                target.id_str,
                self._step_count - reaction_delay,  # type: ignore[attr-defined]
            )
            if steps_since_detection >= reaction_delay:
                detected_targets.append(target)
        return detected_targets

    def _recent_attack_victims(self) -> dict[str, str]:
        """直近に攻撃したユニットごとの、攻撃した相手の ID を返す（ステップ内で一度だけ集計）.

        攻撃の記録（`last_attack_target_id` / `last_attack_target_at`）だけを読む。
        敵の内部状態（ターゲット選択の結果）は読まないので、バトルログで見える
        情報だけで決まる。

        Returns:
            {攻撃したユニットの ID: 攻撃された相手の ID}。`SUPPORT_THREAT_WINDOW_SEC`
            より前の攻撃と、撃破済みのユニットは含めない。
        """
        cached = self._attack_victims_cache
        if cached is not None and cached[0] == self._step_count:
            return cached[1]
        now = self.elapsed_time  # type: ignore[attr-defined]
        victims: dict[str, str] = {}
        for unit in self.units:
            if unit.current_hp <= 0:
                continue
            resources = self.unit_resources.get(unit.id_str, {})  # type: ignore[attr-defined]
            victim_id = resources.get("last_attack_target_id")
            if (
                victim_id is not None
                and now - resources.get("last_attack_target_at", 0.0)
                <= SUPPORT_THREAT_WINDOW_SEC
            ):
                victims[unit.id_str] = victim_id
        self._attack_victims_cache = (self._step_count, victims)
        return victims

    def _supported_unit_ids(self, actor: MobileSuit, priority: str) -> set[str]:
        """SUPPORT / PROTECT で、actor が守る味方のユニット ID を返す.

        SUPPORT は同じ小隊（小隊がなければ同じチーム）の生存している味方。
        PROTECT は撤退ロールの味方で、いなければ SUPPORT と同じにする。
        """
        squad_id = self.squad_id(actor)  # type: ignore[attr-defined]
        allies = [
            u
            for u in self.units
            if u is not actor
            and u.current_hp > 0
            and u.team_id == actor.team_id
            and (squad_id is None or self.squad_id(u) == squad_id)  # type: ignore[attr-defined]
        ]
        if priority == TACTICS_PRIORITY_PROTECT:
            escorted = [
                u
                for u in self.units
                if u is not actor
                and u.current_hp > 0
                and u.team_id == actor.team_id
                and self.unit_role(u) == UNIT_ROLE_WITHDRAW  # type: ignore[attr-defined]
            ]
            if escorted:
                allies = escorted
        return {u.id_str for u in allies}

    def _support_threat_ids(
        self, actor: MobileSuit, candidates: list[MobileSuit]
    ) -> set[str]:
        """Candidates のうち、actor の守る味方を直近に攻撃した敵の ID を返す.

        actor の priority が SUPPORT / PROTECT でなければ空集合。
        """
        priority = (actor.tactics or {}).get("priority")
        if priority not in (TACTICS_PRIORITY_SUPPORT, TACTICS_PRIORITY_PROTECT):
            return set()
        supported = self._supported_unit_ids(actor, priority)
        if not supported:
            return set()
        victims = self._recent_attack_victims()
        return {c.id_str for c in candidates if victims.get(c.id_str) in supported}

    def _distance_between(self, actor: MobileSuit, target: MobileSuit) -> float:
        """2 機の間の距離 (m) を返す."""
        return float(
            np.linalg.norm(target.position.to_numpy() - actor.position.to_numpy())
        )

    def _candidates_in_weapon_range(
        self, actor: MobileSuit, candidates: list[MobileSuit]
    ) -> list[MobileSuit]:
        """最も長い武器の射程内にいる敵を返す. いなければ candidates をそのまま返す."""
        max_range = max((w.range for w in actor.weapons), default=0.0)
        in_range = [
            c for c in candidates if self._distance_between(actor, c) <= max_range
        ]
        return in_range or candidates

    def _random_target_id(self, actor: MobileSuit, candidates: list[MobileSuit]) -> str:
        """RANDOM で狙う敵の ID を返す.

        選び直すのは、前に選んだ敵が候補から外れたときだけ。
        毎ステップ選び直すと、機体が向きを変え続けて攻撃できない。
        """
        resources = self.unit_resources[actor.id_str]  # type: ignore[attr-defined]
        candidate_ids = [c.id_str for c in candidates]
        if resources.get("random_target_id") not in candidate_ids:
            resources["random_target_id"] = random.choice(candidate_ids)
        return str(resources["random_target_id"])

    def _priority_target_ids(
        self, actor: MobileSuit, candidates: list[MobileSuit]
    ) -> set[str]:
        """Candidates のうち、actor の priority に最も合う敵の ID を返す.

        SUPPORT / PROTECT 以外は、射程内に敵がいればその中から選ぶ。
        同じ値の敵が並んだときは、そのすべてを返す。
        SUPPORT / PROTECT で該当する敵がいなければ空集合を返す。
        """
        priority = (actor.tactics or {}).get("priority", "CLOSEST")
        if priority in (TACTICS_PRIORITY_SUPPORT, TACTICS_PRIORITY_PROTECT):
            return self._support_threat_ids(actor, candidates)
        # 射程内の敵を無視して遠くの敵を追うと、撃たれ続けて一方的に負ける。
        candidates = self._candidates_in_weapon_range(actor, candidates)
        if priority == "RANDOM":
            return {self._random_target_id(actor, candidates)}

        if priority == "WEAKEST":
            values = [-float(c.current_hp) for c in candidates]
        elif priority == "STRONGEST":
            values = [self._calculate_strategic_value(c) for c in candidates]
        elif priority == "THREAT":
            values = [self._calculate_threat_level(actor, c) for c in candidates]
        else:
            values = [-self._distance_between(actor, c) for c in candidates]
        best = max(values)
        return {c.id_str for c, v in zip(candidates, values, strict=True) if v == best}

    def _target_selection_reason(
        self, actor: MobileSuit, target: MobileSuit, score: float
    ) -> tuple[str, str]:
        """Priority に合う敵を選んだときの、ログの理由と詳細を返す."""
        priority = (actor.tactics or {}).get("priority", "CLOSEST")
        if priority == "CLOSEST":
            return priority, f"距離: {int(self._distance_between(actor, target))}m"
        if priority == "WEAKEST":
            return priority, f"HP: {target.current_hp}"
        if priority == "STRONGEST":
            value = self._calculate_strategic_value(target)
            return priority, f"戦略価値: {value:.1f}"
        if priority == "THREAT":
            value = self._calculate_threat_level(actor, target)
            return priority, f"脅威度: {value:.2f}"
        return priority, f"優先度スコア: {score:.3f}"

    def _select_target_legacy(self, actor: MobileSuit) -> MobileSuit | None:
        """ターゲットを選択する（戦術と索敵状態に基づくレガシー実装）.

        Note:
            Phase 3以降で廃止予定。フォールバック用として残す。
        """
        detected_targets = self._get_detected_targets(actor)

        # ターゲットが存在しない場合はNoneを返す
        # （呼び出し元の_action_phaseで_search_movementが実行される）
        if not detected_targets:
            return None

        # 戦術に基づいてターゲットを選択
        tactics_priority = actor.tactics.get("priority", "CLOSEST")
        pos_actor = actor.position.to_numpy()

        if tactics_priority == "WEAKEST":
            # 最もHPが低い敵を選択
            target = min(detected_targets, key=lambda t: t.current_hp)
            self._log_target_selection(  # type: ignore[attr-defined]
                actor, target, "WEAKEST", f"HP: {target.current_hp}"
            )
        elif tactics_priority == "STRONGEST":
            # 戦略価値が最も高い敵を選択
            target = max(
                detected_targets, key=lambda t: self._calculate_strategic_value(t)
            )
            strategic_value = self._calculate_strategic_value(target)
            self._log_target_selection(  # type: ignore[attr-defined]
                actor, target, "STRONGEST", f"戦略価値: {strategic_value:.1f}"
            )
        elif tactics_priority == "THREAT":
            # 脅威度が最も高い敵を選択
            target = max(
                detected_targets, key=lambda t: self._calculate_threat_level(actor, t)
            )
            threat_level = self._calculate_threat_level(actor, target)
            self._log_target_selection(  # type: ignore[attr-defined]
                actor, target, "THREAT", f"脅威度: {threat_level:.2f}"
            )
        elif tactics_priority in (TACTICS_PRIORITY_SUPPORT, TACTICS_PRIORITY_PROTECT):
            # 味方を攻撃している敵のうち最も近い敵。いなければ CLOSEST と同じ
            threats = self._support_threat_ids(actor, detected_targets)
            pool = [t for t in detected_targets if t.id_str in threats]
            target = min(
                pool or detected_targets,
                key=lambda t: np.linalg.norm(t.position.to_numpy() - pos_actor),
            )
            distance = np.linalg.norm(target.position.to_numpy() - pos_actor)
            if pool:
                self._log_target_selection(  # type: ignore[attr-defined]
                    actor, target, tactics_priority, f"距離: {int(distance)}m"
                )
            else:
                self._log_target_selection(  # type: ignore[attr-defined]
                    actor, target, "CLOSEST", f"距離: {int(distance)}m"
                )
        elif tactics_priority == "RANDOM":
            import random

            # ランダムに敵を選択
            target = random.choice(detected_targets)
            self._log_target_selection(actor, target, "RANDOM", "ランダム選択")  # type: ignore[attr-defined]
        else:  # CLOSEST (デフォルト)
            # 最も近い敵を選択
            target = min(
                detected_targets,
                key=lambda t: np.linalg.norm(t.position.to_numpy() - pos_actor),
            )
            distance = np.linalg.norm(target.position.to_numpy() - pos_actor)
            self._log_target_selection(  # type: ignore[attr-defined]
                actor, target, "CLOSEST", f"距離: {int(distance)}m"
            )
        return target

    def _select_target_fuzzy(self, actor: MobileSuit) -> MobileSuit | None:
        """ターゲットを選択する（ファジィ推論による動的優先度スコア計算、ステップ内キャッシュ付き）.

        1ユニット・1ステップあたり最大3回（`ai_decision.py` から2回、
        `action_handler.py` から1回）呼ばれるが、推論結果はステップ内で
        使い回してよい（Issue #454）。ただしキャッシュ後にキャッシュ対象の
        ターゲットが撃破された場合（同一ステップの行動フェーズで他ユニットが
        先に倒すケース）は再計算する。位置・武器クールダウン等は行動フェーズ
        でのみ変化し、行動フェーズ中の各ユニットの処理順で先行するユニットの
        攻撃・移動が後続ユニットの候補選定に影響しうる点は無視できる誤差として
        許容する（既存の勝敗分布・撃墜数分布への統計的影響がないことを
        `sim_bench.BenchRunner` で確認済み）。

        Args:
            actor: 選択を行う機体

        Returns:
            選択されたターゲット。候補が0件の場合は None。
        """
        unit_id = actor.id_str
        cached = self._fuzzy_target_cache.get(unit_id)
        if cached is not None:
            cached_step, cached_target = cached
            if cached_step == self._step_count and (
                cached_target is None or cached_target.current_hp > 0
            ):
                return cached_target

        target = self._charge_target(actor)
        if target is None:
            target = self._select_target_fuzzy_uncached(actor)
        self._fuzzy_target_cache[unit_id] = (self._step_count, target)
        return target

    def _charge_target(self, actor: MobileSuit) -> MobileSuit | None:
        """ブーストで格闘へ突入している相手を返す. 突入中でなければ None.

        突入の途中で相手を変えると、胴体だけが先に別の敵を向き、
        後退中とみなされてブーストが終わる。撃破するか見失うまで変えない。
        """
        resources = self.unit_resources[actor.id_str]  # type: ignore[attr-defined]
        target_id = resources.get("charge_target_id")
        if (
            target_id is None
            or not resources.get("is_boosting", False)
            or resources.get("current_action") != "ENGAGE_MELEE"
        ):
            return None
        return next(
            (t for t in self._get_detected_targets(actor) or [] if t.id == target_id),
            None,
        )

    def _select_target_fuzzy_uncached(self, actor: MobileSuit) -> MobileSuit | None:
        """`_select_target_fuzzy` の実処理（キャッシュを介さず毎回推論を実行する）."""
        detected_targets = self._get_detected_targets(actor)

        # ターゲットが存在しない場合はNoneを返す
        if not detected_targets:
            return None

        pos_actor = actor.position.to_numpy()

        # 戦略モードに応じたターゲット選択エンジンを選択
        strategy_mode = self._resolve_strategy_mode(actor)  # type: ignore[attr-defined]
        target_engine = self._strategy_engines.get(strategy_mode, {}).get(  # type: ignore[attr-defined]
            "target",
            self._target_selection_fuzzy_engine,  # type: ignore[attr-defined]
        )

        # 各候補にファジィ推論を実行し優先度スコアを計算
        try:
            best_target: MobileSuit | None = None
            best_score: float = -1.0
            best_fuzzy_scores: dict | None = None
            all_scores: dict[str, float] = {}
            preferred_ids = self._priority_target_ids(actor, detected_targets)

            for candidate in detected_targets:
                pos_candidate = candidate.position.to_numpy()
                distance = float(np.linalg.norm(pos_candidate - pos_actor))
                distance = min(distance, _TARGET_SELECTION_MAX_DIST)

                hp_ratio = candidate.current_hp / max(1, candidate.max_hp)
                attack_power = self._calculate_attack_power(candidate)
                unit_id_candidate = candidate.id_str
                candidate_action = self.unit_resources.get(unit_id_candidate, {}).get(  # type: ignore[attr-defined]
                    "current_action", "MOVE"
                )
                is_attacking_ally = 1.0 if candidate_action == "ATTACK" else 0.0

                fuzzy_inputs = {
                    "target_hp_ratio": hp_ratio,
                    "target_distance": distance,
                    "target_attack_power": attack_power,
                    "is_attacking_ally": is_attacking_ally,
                }

                result, debug = target_engine.infer_with_debug(fuzzy_inputs)
                score = result.get("target_priority", 0.0)
                if candidate.id_str in preferred_ids:
                    score += PRIORITY_TARGET_SCORE_BONUS
                all_scores[candidate.id_str] = score

                if score > best_score:
                    best_score = score
                    best_target = candidate
                    best_fuzzy_scores = {
                        "layer": "target_selection",
                        "selected_target_id": candidate.id_str,
                        "score": score,
                        "inputs": fuzzy_inputs,
                        "fuzzified": debug.get("fuzzified", {}),
                        "activations": debug.get("activations", {}),
                    }

            if best_target is None:
                # フォールバック: CLOSEST
                best_target = min(
                    detected_targets,
                    key=lambda t: np.linalg.norm(t.position.to_numpy() - pos_actor),
                )
                fallback_distance = float(
                    np.linalg.norm(best_target.position.to_numpy() - pos_actor)
                )
                self._log_target_selection(  # type: ignore[attr-defined]
                    actor,
                    best_target,
                    "CLOSEST",
                    f"距離: {int(fallback_distance)}m",
                )
                return best_target

            # ループ完了後に全候補スコアを記録
            if best_fuzzy_scores is not None:
                best_fuzzy_scores["all_scores"] = all_scores

            if best_target.id_str in preferred_ids:
                reason, details = self._target_selection_reason(
                    actor, best_target, best_score
                )
            else:
                reason, details = "FUZZY", f"優先度スコア: {best_score:.3f}"
            self._log_target_selection(  # type: ignore[attr-defined]
                actor,
                best_target,
                reason,
                details,
                fuzzy_scores=best_fuzzy_scores,
            )
            return best_target

        except (KeyError, ValueError, ZeroDivisionError, AttributeError):
            # 推論失敗時は CLOSEST フォールバック
            fallback = min(
                detected_targets,
                key=lambda t: np.linalg.norm(t.position.to_numpy() - pos_actor),
            )
            fallback_distance = float(
                np.linalg.norm(fallback.position.to_numpy() - pos_actor)
            )
            self._log_target_selection(  # type: ignore[attr-defined]
                actor, fallback, "CLOSEST", f"距離: {int(fallback_distance)}m"
            )
            return fallback

    def _is_weapon_usable(self, actor: MobileSuit, weapon: Weapon) -> bool:
        """武器が現在使用可能か判定する（クールダウン・EN・弾薬をチェック）.

        Args:
            actor: 使用するユニット
            weapon: チェック対象の武器

        Returns:
            True if the weapon can be used, False otherwise.
        """
        unit_id = actor.id_str
        resources = self.unit_resources[unit_id]  # type: ignore[attr-defined]
        weapon_state = self._get_or_init_weapon_state(weapon, resources)  # type: ignore[attr-defined]
        can_use, _ = self._check_attack_resources(weapon, weapon_state, resources)  # type: ignore[attr-defined]
        return can_use

    def _cooldown_only_remaining_sec(
        self, actor: MobileSuit, weapon: Weapon
    ) -> float | None:
        """武器が再使用待ちだけで使用不能なとき、その残り時間を返す.

        Returns:
            再使用待ちの残り秒数。弾切れ・EN 不足でも使えない場合と、
            再使用待ちでない場合は None。
        """
        unit_id = actor.id_str
        resources = self.unit_resources[unit_id]  # type: ignore[attr-defined]
        weapon_state = self._get_or_init_weapon_state(weapon, resources)  # type: ignore[attr-defined]
        remaining = float(weapon_state.get("cooldown_remaining_sec", 0.0))
        if remaining <= 0.0:
            return None
        # 再使用待ちを外した状態で判定し、弾薬・EN が足りるかだけを見る。
        can_use_after_cooldown, _ = self._check_attack_resources(  # type: ignore[attr-defined]
            weapon, {**weapon_state, "cooldown_remaining_sec": 0.0}, resources
        )
        return remaining if can_use_after_cooldown else None

    def _becomes_usable_by_waiting(self, actor: MobileSuit, weapon: Weapon) -> bool:
        """武器が今使えるか、再使用待ちと EN の回復を待てば使えるかを返す."""
        if self._is_weapon_usable(actor, weapon):
            return True
        resources = self.unit_resources[actor.id_str]  # type: ignore[attr-defined]
        weapon_state = self._get_or_init_weapon_state(weapon, resources)  # type: ignore[attr-defined]
        expected_en = (
            float(actor.max_en) if actor.en_recovery > 0 else resources["current_en"]
        )
        can_use, _ = self._check_attack_resources(  # type: ignore[attr-defined]
            weapon,
            {**weapon_state, "cooldown_remaining_sec": 0.0},
            {**resources, "current_en": expected_en},
        )
        return can_use

    def _waits_for_reaching_weapon(
        self, actor: MobileSuit, target: MobileSuit, held: Weapon, candidate: Weapon
    ) -> bool:
        """手持ちの射撃武器を待つ方が、候補の射撃武器に替えるより早く届くかを返す.

        再使用待ちの長い武器で遠くを撃つ機体が、撃つたびに射程の短い武器へ替えて
        自分から近づくのを防ぐ。
        """
        if is_melee_weapon(held) or is_melee_weapon(candidate):
            return False
        distance = self._distance_between(actor, target)
        return (
            candidate.range < distance <= held.range
            and self._becomes_usable_by_waiting(actor, held)
        )

    def _select_weapon_fuzzy(
        self, actor: MobileSuit, target: MobileSuit
    ) -> Weapon | None:
        """武器を選択する（ファジィ推論による動的スコア計算）.

        使用可能な武器（クールダウン=0・EN残量≥コスト・弾薬残量>0）に対して
        ファジィ推論を実行し、最高 weapon_score の武器を選択する。
        格闘武器のスコアには `tactics.range` ごとの値を足す。
        推論失敗時は最初の使用可能武器にフォールバックする。

        Args:
            actor: 武器を選択するユニット
            target: 攻撃対象ユニット

        Returns:
            選択された武器。使用可能な武器が0件の場合は None。
        """
        # 使用可能な武器（クールダウン・EN・弾薬チェック）をリストアップ
        usable_weapons = [w for w in actor.weapons if self._is_weapon_usable(actor, w)]

        if not usable_weapons:
            return None

        # 仕切り直しの後は射撃武器から選ぶ。使える射撃武器が無ければ格闘武器も選ぶ。
        if self._prefers_ranged(actor.id_str):  # type: ignore[attr-defined]
            usable_ranged = [w for w in usable_weapons if not is_melee_weapon(w)]
            if usable_ranged:
                usable_weapons = usable_ranged

        unit_id = actor.id_str
        resources = self.unit_resources[unit_id]  # type: ignore[attr-defined]
        melee_bias = melee_weapon_score_bias(tactics_range(actor))

        # ターゲットの耐性値を取得
        target_beam_resistance = float(getattr(target, "beam_resistance", 0.0))
        target_physical_resistance = float(getattr(target, "physical_resistance", 0.0))

        # 距離計算（最大値でクランプ）
        pos_actor = actor.position.to_numpy()
        pos_target = target.position.to_numpy()
        distance = float(np.linalg.norm(pos_target - pos_actor))
        distance = min(distance, _WEAPON_SELECTION_MAX_DIST)

        # アクターの現在EN比率を計算
        current_en = float(resources["current_en"])
        max_en = float(max(1, actor.max_en))
        current_en_ratio = current_en / max_en

        # 戦略モードに応じた武器選択エンジンを選択
        strategy_mode = self._resolve_strategy_mode(actor)  # type: ignore[attr-defined]
        weapon_engine = self._strategy_engines.get(strategy_mode, {}).get(  # type: ignore[attr-defined]
            "weapon",
            self._weapon_selection_fuzzy_engine,  # type: ignore[attr-defined]
        )

        try:
            best_weapon: Weapon | None = None
            best_score: float = -1.0
            best_fuzzy_scores: dict | None = None
            all_scores: dict[str, float] = {}

            for weapon in usable_weapons:
                # 武器の弾薬比率を計算（無制限弾薬の場合は 1.0）
                weapon_state = resources["weapon_states"].get(weapon.id, {})
                current_ammo = weapon_state.get("current_ammo")
                if weapon.max_ammo is not None and weapon.max_ammo > 0:
                    ammo_ratio = float(current_ammo or 0) / weapon.max_ammo
                else:
                    ammo_ratio = 1.0

                # ビーム武器か実弾武器かを数値化（TRUE=1.0 / FALSE=0.0）
                weapon_is_beam = (
                    1.0 if getattr(weapon, "type", "PHYSICAL") == "BEAM" else 0.0
                )
                weapon_is_melee = (
                    1.0
                    if getattr(weapon, "weapon_type", "RANGED") == "MELEE"
                    or getattr(weapon, "is_melee", False)
                    else 0.0
                )

                fuzzy_inputs = {
                    "distance_to_target": distance,
                    "optimal_range_ratio": self._optimal_range_ratio(distance, weapon),
                    "current_en_ratio": current_en_ratio,
                    "ammo_ratio": ammo_ratio,
                    "target_beam_resistance": target_beam_resistance,
                    "target_physical_resistance": target_physical_resistance,
                    "weapon_is_beam": weapon_is_beam,
                    "weapon_is_melee": weapon_is_melee,
                }

                result, debug = weapon_engine.infer_with_debug(fuzzy_inputs)
                score = result.get("weapon_score", 0.0)
                if weapon_is_melee:
                    score += melee_bias
                all_scores[str(weapon.id)] = score

                if score > best_score:
                    best_score = score
                    best_weapon = weapon
                    best_fuzzy_scores = {
                        "layer": "weapon_selection",
                        "selected_weapon_id": str(weapon.id),
                        "selected_weapon_name": weapon.name,
                        "score": score,
                        "inputs": fuzzy_inputs,
                        "fuzzified": debug.get("fuzzified", {}),
                        "activations": debug.get("activations", {}),
                    }

            if best_fuzzy_scores is not None:
                best_fuzzy_scores["all_scores"] = all_scores

            # 武装持ち替え判定（BALANCEDポリシー）用に武器ごとのスコアを保持する
            self._weapon_score_cache[unit_id] = all_scores

            return best_weapon

        except (KeyError, ValueError, ZeroDivisionError, AttributeError):
            # 推論失敗時は最初の使用可能武器をフォールバックとして返す
            self._weapon_score_cache[unit_id] = {}
            return usable_weapons[0]

    @staticmethod
    def _optimal_range_ratio(distance: float, weapon: Weapon) -> float:
        """現在の距離を武器の最適距離で割った比を返す.

        1.0 が最適距離。射程外になる比は武器ごとに異なる（射程 ÷ 最適距離）。
        """
        optimal_range = float(getattr(weapon, "optimal_range", 0.0) or 0.0)
        if optimal_range <= 0.0:
            return 1.0
        return min(distance / optimal_range, _WEAPON_SELECTION_MAX_RANGE_RATIO)

    def _balanced_should_switch(
        self, unit_id: str, active_weapon: Weapon | None, candidate: Weapon
    ) -> bool:
        """BALANCED（おまかせ）で持ち替えるかを返す.

        期待効果が拘束コストに見合う場合だけ持ち替える。
        射撃優先中は格闘武器から必ず持ち替える。射撃武器しか候補に無く、
        格闘武器のスコアが無いため、スコア差では判断できない。
        """
        if (
            active_weapon is not None
            and is_melee_weapon(active_weapon)
            and self._prefers_ranged(unit_id)  # type: ignore[attr-defined]
        ):
            return True
        scores = self._weapon_score_cache.get(unit_id, {})
        active_score = (
            scores.get(str(active_weapon.id), 0.0) if active_weapon is not None else 0.0
        )
        candidate_score = scores.get(str(candidate.id), 0.0)
        return candidate_score - active_score >= WEAPON_SWITCH_BALANCED_SCORE_MARGIN

    def _select_weapon_with_switch_policy(
        self, actor: MobileSuit, target: MobileSuit
    ) -> Weapon | None:
        """持ち替えポリシーを踏まえて、実際に攻撃に使う武器を選択する.

        `_select_weapon_fuzzy()` が「今この瞬間に最も適した武器」を返すのに対し、
        本メソッドは「現在の手持ち武器（`active_weapon_id`）」の概念を導入し、
        `tactics["weapon_switch_policy"]`（NEVER/RACK_ONLY/BALANCED/AGGRESSIVE）に
        応じて実際に持ち替えるかどうかを判断する。持ち替えを実行する場合は
        `weapon_switch_lock_remaining_sec` をセットして行動不能タイムを開始し、
        このステップでは攻撃を行わない（`None` を返す）。

        Returns:
            実際に攻撃に使う武器。持ち替え中・使用可能な武器が無い場合は None。
        """
        unit_id = actor.id_str
        resources = self.unit_resources[unit_id]  # type: ignore[attr-defined]

        # 持ち替え中は移動のみ可能（攻撃不可）
        if resources.get("weapon_switch_lock_remaining_sec", 0.0) > 0.0:
            return None

        fuzzy_best = self._select_weapon_fuzzy(actor, target)
        active_weapon_id = resources.get("active_weapon_id")

        if fuzzy_best is None:
            # 使用可能な武器が一つもない
            resources["active_weapon_id"] = None
            return None

        if active_weapon_id is None:
            # 初回の武器選択（持ち替えではないため拘束タイムは発生しない）
            resources["active_weapon_id"] = fuzzy_best.id
            return fuzzy_best

        if fuzzy_best.id == active_weapon_id:
            return fuzzy_best

        active_weapon = next(
            (w for w in actor.weapons if w.id == active_weapon_id), None
        )
        active_usable = active_weapon is not None and self._is_weapon_usable(  # type: ignore[attr-defined]
            actor, active_weapon
        )

        policy = actor.tactics.get("weapon_switch_policy", DEFAULT_WEAPON_SWITCH_POLICY)
        pilot_stats = self.unit_pilot_stats.get(unit_id, PilotStats())
        lock_sec = calculate_weapon_switch_lock_sec(
            WEAPON_SWITCH_LOCK_BASE_SEC, pilot_stats.ref
        )

        if not active_usable:
            # 再使用待ちが持ち替え時間以内に終わるなら、待つ方が早く撃てる。
            # AGGRESSIVE も待つ。待っても失う攻撃機会は無いため。
            # 弾切れ・EN 不足のときは持ち替える。
            cooldown_remaining = (
                self._cooldown_only_remaining_sec(actor, active_weapon)
                if active_weapon is not None
                else None
            )
            should_switch = (
                policy != WEAPON_SWITCH_POLICY_NEVER
                and (cooldown_remaining is None or cooldown_remaining > lock_sec)
                and not (
                    active_weapon is not None
                    and self._waits_for_reaching_weapon(
                        actor, target, active_weapon, fuzzy_best
                    )
                )
            )
        elif policy == WEAPON_SWITCH_POLICY_NEVER:
            should_switch = False
        elif policy == WEAPON_SWITCH_POLICY_RACK_ONLY:
            # 使用可能な間は持ち替えない
            should_switch = False
        elif policy == WEAPON_SWITCH_POLICY_AGGRESSIVE:
            should_switch = True
        else:
            should_switch = self._balanced_should_switch(
                unit_id, active_weapon, fuzzy_best
            )

        if not should_switch:
            return active_weapon if active_usable else None

        # 持ち替えを実行: 行動不能タイムを開始する（このステップは攻撃不可）
        resources["weapon_switch_lock_remaining_sec"] = lock_sec
        resources["active_weapon_id"] = fuzzy_best.id
        self.logs.append(  # type: ignore[attr-defined]
            BattleLog(
                timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                actor_id=actor.id,
                action_type="WEAPON_SWITCH_START",
                message=(
                    f"{self._format_actor_name(actor)}は"  # type: ignore[attr-defined]
                    f"[{fuzzy_best.name}]への持ち替えを開始した"
                    f"（残り{lock_sec:.1f}s は攻撃不可）"
                ),
                position_snapshot=actor.position,
            )
        )
        return None
