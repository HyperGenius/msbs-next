# backend/app/engine/action_handler.py
"""アクションフェーズ・ブーストダッシュ・格闘処理のミックスイン."""

from typing import TYPE_CHECKING

import numpy as np

from app.engine.battle_utils import is_melee_weapon
from app.engine.build_diagnosis import BlockedReason, blocked_attack_diagnosis
from app.engine.constants import MELEE_LUNGE_REACH
from app.engine.facing import is_unit_backpedaling
from app.engine.step_move import STEP_LUNGE, StepMotion
from app.models.models import BattleLog, MobileSuit, Vector3, Weapon

if TYPE_CHECKING:
    pass


# ブーストを続ける行動。ほかの行動へ移ったら、終了条件を調べる処理を通らないため終える。
_BOOST_ACTIONS = frozenset({"BOOST_DASH", "ENGAGE_MELEE", "DISENGAGE"})


class ActionHandlerMixin:
    """アクションフェーズ・ブーストダッシュ・格闘処理のミックスイン."""

    def _action_phase(self, actor: MobileSuit, dt: float = 0.1) -> None:
        """片方のユニットの行動処理."""
        # 既に撃墜されていたら何もしない
        if actor.current_hp <= 0:
            return

        # 撤退完了済みのユニットは行動しない
        unit_id = str(actor.id)
        if self.unit_resources[unit_id].get("status") == "RETREATED":  # type: ignore[attr-defined]
            return

        self._finish_step(actor)  # type: ignore[attr-defined]

        if self._is_withdrawing(actor):  # type: ignore[attr-defined]
            self._withdraw_action(actor, dt)
            return

        if self._continue_melee_maneuver(actor, dt):
            return

        # ファジィ推論で決定した行動を取得
        current_action = self.unit_resources[unit_id].get("current_action", "MOVE")  # type: ignore[attr-defined]
        if (
            self.unit_resources[unit_id].get("is_boosting", False)  # type: ignore[attr-defined]
            and current_action not in _BOOST_ACTIONS
        ):
            self._end_boost(actor, "間合いを詰め終えた")  # type: ignore[attr-defined]

        # ターゲット選択
        target = self._select_target_fuzzy(actor)  # type: ignore[attr-defined]
        if not target:
            # 発見済みの敵がいない場合、最も近い未発見の敵の方向へ移動
            self._search_movement(actor, dt)  # type: ignore[attr-defined]
            return

        pos_actor = actor.position.to_numpy()
        pos_target = target.position.to_numpy()
        diff_vector = pos_target - pos_actor
        distance = float(np.linalg.norm(diff_vector))

        # 突入の途中で持ち替えを始めると、攻撃できないまま敵を通り過ぎる。
        weapon = self._charge_weapon(actor) or self._select_weapon_with_switch_policy(  # type: ignore[attr-defined]
            actor, target
        )

        if self._handle_weapon_switch_lock(
            actor,
            target,
            current_action,
            pos_actor,
            pos_target,
            diff_vector,
            distance,
            dt,
        ):
            return

        if weapon is None:
            weapon = self._resolve_fallback_weapon(actor, unit_id)

        handler = {
            "ATTACK": self._handle_attack_action,
            "ENGAGE_MELEE": self._handle_engage_melee_action,
            "BOOST_DASH": self._handle_boost_dash_action,
            "HIT_AND_AWAY": self._handle_hit_and_away_action,
            "DISENGAGE": self._handle_disengage_action,
        }.get(current_action)
        if handler is not None:
            handler(
                actor, target, weapon, pos_actor, pos_target, diff_vector, distance, dt
            )
        else:
            # MOVE 行動（RETREAT フォールバックを含む）: 移動のみ（攻撃対象引力なし）
            self._process_movement(  # type: ignore[attr-defined]
                actor, pos_actor, pos_target, diff_vector, distance, dt
            )

    def _withdraw_action(self, actor: MobileSuit, dt: float) -> None:
        """撤退ロールの行動処理: 撤退ポイントへ向かい、射程内の敵には撃ち返す.

        ターゲットへは寄らない。格闘武器は敵に寄らないと届かないため使わない。
        武装の持ち替え中と、撃ち返さない設定（`hold_fire`）のときは移動だけする。
        """
        pos_actor = actor.position.to_numpy()
        target = (
            None
            if self._holds_fire_while_withdrawing(actor)  # type: ignore[attr-defined]
            else self._select_target_fuzzy(actor)  # type: ignore[attr-defined]
        )
        unit_id = str(actor.id)
        if (
            target is not None
            and self.unit_resources[unit_id].get(  # type: ignore[attr-defined]
                "weapon_switch_lock_remaining_sec", 0.0
            )
            <= 0.0
        ):
            weapon = self._select_weapon_with_switch_policy(actor, target)  # type: ignore[attr-defined]
            if weapon is None:
                weapon = self._resolve_fallback_weapon(actor, unit_id)
            distance = float(np.linalg.norm(target.position.to_numpy() - pos_actor))
            if (
                weapon is not None
                and not is_melee_weapon(weapon)
                and distance <= weapon.range
            ):
                self._process_attack(actor, target, distance, pos_actor, weapon)  # type: ignore[attr-defined]

        retreat_point = min(
            self._applicable_retreat_points(actor),  # type: ignore[attr-defined]
            key=lambda rp: float(np.linalg.norm(rp.position.to_numpy() - pos_actor)),
        )
        diff_vector = retreat_point.position.to_numpy() - pos_actor
        self._process_movement(  # type: ignore[attr-defined]
            actor,
            pos_actor,
            retreat_point.position.to_numpy(),
            diff_vector,
            float(np.linalg.norm(diff_vector)),
            dt,
        )

    def _resolve_fallback_weapon(
        self, actor: MobileSuit, unit_id: str
    ) -> Weapon | None:
        """武器選択が None を返した際のフォールバック武器を解決する.

        `_select_weapon_with_switch_policy()` が管理する
        `unit_resources[unit_id]["active_weapon_id"]`（現在の手持ち武器）を
        `actor.get_active_weapon()`（`MobileSuit.active_weapon_index` 基準の
        別系統の状態）より優先する。両者が乖離すると、意図しない武器で
        攻撃可否を判定してしまうため。
        """
        active_weapon_id = self.unit_resources[unit_id].get("active_weapon_id")  # type: ignore[attr-defined]
        if active_weapon_id is not None:
            active_weapon = next(
                (w for w in actor.weapons if w.id == active_weapon_id), None
            )
            if active_weapon is not None:
                return active_weapon
        return actor.get_active_weapon()

    def _handle_attack_action(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: object,
        pos_actor: np.ndarray,
        pos_target: np.ndarray,
        diff_vector: np.ndarray,
        distance: float,
        dt: float,
    ) -> None:
        """ATTACK行動処理: 攻撃可能なら攻撃した上で、いずれの場合も移動する.

        攻撃中も慣性を継続させるため移動処理を実行する (Issue #365/#366)。
        _process_attack() は actor.position を変更しないため pos_actor/diff_vector は有効。
        格闘武器が届く近さなら、踏み込み・斬撃・離脱の一続きの動きにする。
        """
        if isinstance(weapon, Weapon) and self._try_melee_maneuver(
            actor, target, weapon, distance, dt
        ):
            return
        if weapon and isinstance(weapon, Weapon) and distance <= weapon.range:
            self._process_attack(actor, target, distance, pos_actor, weapon)  # type: ignore[attr-defined]
        self._process_movement(  # type: ignore[attr-defined]
            actor, pos_actor, pos_target, diff_vector, distance, dt, target=target
        )

    def _handle_weapon_switch_lock(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        current_action: str,
        pos_actor: np.ndarray,
        pos_target: np.ndarray,
        diff_vector: np.ndarray,
        distance: float,
        dt: float,
    ) -> bool:
        """武装持ち替え中なら移動のみ処理して True を返す（攻撃不可）.

        Returns:
            持ち替え中で移動のみ処理した場合 True。呼び出し元はこの場合、
            以降の攻撃系アクション分岐を実行せずに戻る。
        """
        unit_id = str(actor.id)
        resources = self.unit_resources[unit_id]  # type: ignore[attr-defined]
        remaining = resources.get("weapon_switch_lock_remaining_sec", 0.0)
        if remaining <= 0.0:
            return False
        self._check_boost_cancel(actor, None, dt)  # type: ignore[attr-defined]

        if current_action in ("ATTACK", "ENGAGE_MELEE", "BOOST_DASH", "HIT_AND_AWAY"):
            self.logs.append(  # type: ignore[attr-defined]
                BattleLog(
                    timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                    actor_id=actor.id,
                    action_type="WAIT",
                    message=(
                        f"{self._format_actor_name(actor)}は武装切替中のため攻撃できない"  # type: ignore[attr-defined]
                        f"（残り{remaining:.1f}s、移動のみ可能）"
                    ),
                    position_snapshot=actor.position,
                    velocity_snapshot=Vector3.from_numpy(resources["velocity_vec"]),
                    diagnosis=blocked_attack_diagnosis(BlockedReason.WEAPON_SWITCH),
                )
            )
        self._process_movement(  # type: ignore[attr-defined]
            actor, pos_actor, pos_target, diff_vector, distance, dt, target=target
        )
        return True

    def _handle_hit_and_away_action(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: object,
        pos_actor: np.ndarray,
        pos_target: np.ndarray,
        diff_vector: np.ndarray,
        distance: float,
        dt: float,
    ) -> None:
        """Hit-and-Away行動処理 (Issue #368 A-2).

        1ステップ内で3フェーズを処理:
        ① ターゲットが射程外 → 接近移動
        ② 射程内 → _process_attack() で攻撃
        ③ 攻撃完了後 → ターゲットを斥力源として離脱移動
        """
        unit_id = str(actor.id)
        if weapon and isinstance(weapon, Weapon) and distance <= weapon.range:
            # フェーズ②: 射程内 → 攻撃
            self._process_attack(actor, target, distance, pos_actor, weapon)  # type: ignore[attr-defined]
            # フェーズ③: 攻撃後 → ターゲットを斥力源として離脱
            # _calculate_potential_field() の HIT_AND_AWAY ケースでターゲット斥力を適用
            self._process_movement(  # type: ignore[attr-defined]
                actor, pos_actor, pos_target, diff_vector, distance, dt, target=target
            )
        else:
            # フェーズ①: 射程外 → 接近移動
            # MOVE アクション扱いで最近敵への引力を有効化し、処理後に HIT_AND_AWAY に戻す
            self.unit_resources[unit_id]["current_action"] = "MOVE"  # type: ignore[attr-defined]
            self._process_movement(  # type: ignore[attr-defined]
                actor, pos_actor, pos_target, diff_vector, distance, dt, target=target
            )
            self.unit_resources[unit_id]["current_action"] = "HIT_AND_AWAY"  # type: ignore[attr-defined]

    def _handle_disengage_action(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: object,
        pos_actor: np.ndarray,
        pos_target: np.ndarray,
        diff_vector: np.ndarray,
        distance: float,
        dt: float,
    ) -> None:
        """仕切り直し行動処理: 射撃武器が射程内なら撃ち、ターゲットから離れる.

        格闘武器では攻撃しない。ブーストは最大継続時間か EN 枯渇で終える。
        ブーストの終了判定にはターゲットを渡さない。ターゲットに近いと終える条件が、
        後退と食い違うため。
        """
        if (
            isinstance(weapon, Weapon)
            and not is_melee_weapon(weapon)
            and distance <= weapon.range
        ):
            self._process_attack(actor, target, distance, pos_actor, weapon)  # type: ignore[attr-defined]
        self._check_boost_cancel(actor, None, dt)  # type: ignore[attr-defined]
        self._process_movement(  # type: ignore[attr-defined]
            actor, pos_actor, pos_target, diff_vector, distance, dt, target=target
        )

    def _handle_boost_dash_action(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: object,
        pos_actor: np.ndarray,
        pos_target: np.ndarray,
        diff_vector: np.ndarray,
        distance: float,
        dt: float,
    ) -> None:
        """ブーストダッシュ行動処理 (Phase B)."""
        unit_id = str(actor.id)
        resources = self.unit_resources[unit_id]  # type: ignore[attr-defined]
        is_boosting = resources.get("is_boosting", False)
        cooldown_remaining = resources.get("boost_cooldown_remaining", 0.0)

        if (
            not is_boosting
            and cooldown_remaining <= 0.0
            and not is_unit_backpedaling(resources)
        ):
            self._start_boost(actor)  # type: ignore[attr-defined]

        # ブーストキャンセル判定
        cancelled = self._check_boost_cancel(actor, target, dt)  # type: ignore[attr-defined]

        if cancelled:
            # キャンセル後は遠距離攻撃試行
            if weapon and isinstance(weapon, Weapon) and distance <= weapon.range:
                self._process_attack(actor, target, distance, pos_actor, weapon)  # type: ignore[attr-defined]
                # ブーストキャンセル後も慣性を継続させる (Issue #365/#366)
                self._process_movement(  # type: ignore[attr-defined]
                    actor,
                    pos_actor,
                    pos_target,
                    diff_vector,
                    distance,
                    dt,
                    target=target,
                )
            else:
                self._process_movement(  # type: ignore[attr-defined]
                    actor,
                    pos_actor,
                    pos_target,
                    diff_vector,
                    distance,
                    dt,
                    target=target,
                )
        else:
            # ブースト継続: ターゲット方向へ高速移動
            self._process_movement(  # type: ignore[attr-defined]
                actor,
                pos_actor,
                pos_target,
                diff_vector,
                distance,
                dt,
                target=target,
            )

    def _charge_weapon(self, actor: MobileSuit) -> Weapon | None:
        """離れた敵へ突入している機体が使う格闘武器を返す. 突入中でなければ None."""
        resources = self.unit_resources[str(actor.id)]  # type: ignore[attr-defined]
        if (
            resources.get("charge_target_id") is None
            or resources.get("current_action") != "ENGAGE_MELEE"
        ):
            return None
        return self._longest_melee_weapon(actor)  # type: ignore[attr-defined]

    def _handle_engage_melee_action(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: object,
        pos_actor: np.ndarray,
        pos_target: np.ndarray,
        diff_vector: np.ndarray,
        distance: float,
        dt: float,
    ) -> None:
        """近接格闘突入行動処理 (Phase C).

        ENGAGE_MELEE アクション:
        1. ターゲットまでの距離 > `_melee_arrival_range()` → BOOST_DASH を実行
        2. それ以内 → ブーストを終え、格闘武器で攻撃

        Args:
            actor: 行動ユニット
            target: ターゲットユニット
            weapon: 選択された武器
            pos_actor: アクターの位置
            pos_target: ターゲットの位置
            diff_vector: ターゲット方向ベクトル
            distance: ターゲットまでの距離
            dt: 時間ステップ幅 (s)
        """
        arrival_range = self._melee_arrival_range(actor)  # type: ignore[attr-defined]
        if distance > arrival_range:
            # ターゲットへ向かってブーストダッシュ
            self._handle_boost_dash_action(
                actor, target, weapon, pos_actor, pos_target, diff_vector, distance, dt
            )
        else:
            # 格闘攻撃範囲内 — 格闘武器で攻撃
            if self.unit_resources[str(actor.id)].get("is_boosting", False):  # type: ignore[attr-defined]
                self._end_boost(actor, f"格闘の間合い ({arrival_range:.0f}m) 以内")  # type: ignore[attr-defined]
            melee_weapon = self._longest_melee_weapon(actor) or (  # type: ignore[attr-defined]
                weapon if isinstance(weapon, Weapon) else None
            )
            if melee_weapon and isinstance(melee_weapon, Weapon):
                self._process_engage_melee(actor, target, pos_actor, melee_weapon, dt)
            elif weapon and isinstance(weapon, Weapon):
                self._process_attack(actor, target, distance, pos_actor, weapon)  # type: ignore[attr-defined]
            else:
                self._process_movement(  # type: ignore[attr-defined]
                    actor,
                    pos_actor,
                    pos_target,
                    diff_vector,
                    distance,
                    dt,
                    target=target,
                )

    def _process_engage_melee(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        pos_actor: np.ndarray,
        weapon: Weapon,
        dt: float = 0.1,
    ) -> None:
        """格闘の間合いでの ENGAGE_MELEE を処理する (Phase C).

        踏み込み・斬撃・離脱の一続きの動きを始める。再使用待ちなどで始められなければ、
        通常の攻撃を試し、攻撃もできなければ間合いを取る移動にする。

        Args:
            actor: 格闘攻撃するユニット
            target: 攻撃対象
            pos_actor: アクターの現在位置
            weapon: 使用する格闘武器
            dt: 時間ステップ幅 (s)
        """
        pos_target = target.position.to_numpy()
        diff_vector = pos_target - pos_actor
        distance = float(np.linalg.norm(diff_vector))
        if self._try_melee_maneuver(actor, target, weapon, distance, dt):
            return

        resources = self.unit_resources[str(actor.id)]  # type: ignore[attr-defined]
        if (
            self._process_attack(actor, target, distance, pos_actor, weapon)  # type: ignore[attr-defined]
            and resources.get("step") is None
        ):
            return
        # ENGAGE_MELEE は間合いを取らず突入するため、ATTACK として間合いを取る。
        resources["current_action"] = "ATTACK"
        self._process_movement(  # type: ignore[attr-defined]
            actor, pos_actor, pos_target, diff_vector, distance, dt, target=target
        )
        resources["current_action"] = "ENGAGE_MELEE"

    def _try_melee_maneuver(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        weapon: Weapon,
        distance: float,
        dt: float,
    ) -> bool:
        """踏み込み・斬撃・離脱の一続きの動きを始める.

        すでに斬れる近さなら、踏み込まずに斬る。
        押し離されている間と、別のステップの途中では始めない。

        Returns:
            始めた場合 True。呼び出し元は、このステップの攻撃と移動をしない。
        """
        resources = self.unit_resources[str(actor.id)]  # type: ignore[attr-defined]
        if (
            not is_melee_weapon(weapon)
            or distance > min(MELEE_LUNGE_REACH, float(weapon.range))
            or resources.get("knockback") is not None
            or resources.get("step") is not None
        ):
            return False
        weapon_state = self._get_or_init_weapon_state(weapon, resources)  # type: ignore[attr-defined]
        if not self._check_attack_resources(weapon, weapon_state, resources)[0]:  # type: ignore[attr-defined]
            return False
        if self._start_lunge(actor, target, weapon.id):  # type: ignore[attr-defined]
            self._advance_step(actor, dt)  # type: ignore[attr-defined]
            return True
        return self._slash_and_backstep(actor, target, weapon, dt)

    def _continue_melee_maneuver(self, actor: MobileSuit, dt: float) -> bool:
        """踏み込みかバックステップの途中なら続ける. 踏み込み終えたら斬る.

        Returns:
            続けた場合 True。False なら、呼び出し元は通常の行動をする。
        """
        resources = self.unit_resources[str(actor.id)]  # type: ignore[attr-defined]
        step: StepMotion | None = resources.get("step")
        if step is None or not step.is_committed:
            return False
        if self._advance_step(actor, dt):  # type: ignore[attr-defined]
            return True
        if step.kind != STEP_LUNGE:
            return False

        target = self._units_by_id.get(step.opponent_id)  # type: ignore[attr-defined]
        weapon = next((w for w in actor.weapons if w.id == step.weapon_id), None)
        if (
            target is None
            or weapon is None
            or target.current_hp <= 0
            or self.unit_resources[str(target.id)].get("status") == "RETREATED"  # type: ignore[attr-defined]
        ):
            return False
        return self._slash_and_backstep(actor, target, weapon, dt)

    def _slash_and_backstep(
        self, actor: MobileSuit, target: MobileSuit, weapon: Weapon, dt: float
    ) -> bool:
        """斬って、バックステップで離れる. 退路が無ければその場に残る.

        鍔迫り合いになったときは、押し離しに任せる。

        Returns:
            斬るか、鍔迫り合いになった場合 True。
        """
        pos_actor = actor.position.to_numpy()
        distance = float(np.linalg.norm(target.position.to_numpy() - pos_actor))
        if distance > weapon.range or not self._process_attack(  # type: ignore[attr-defined]
            actor, target, distance, pos_actor, weapon
        ):
            return False
        resources = self.unit_resources[str(actor.id)]  # type: ignore[attr-defined]
        if resources.get("knockback") is not None or target.current_hp <= 0:
            return True
        if self._start_backstep(actor, target):  # type: ignore[attr-defined]
            self._advance_step(actor, dt)  # type: ignore[attr-defined]
        else:
            resources["velocity_vec"] = np.zeros(3)
        return True

    def _log_target_selection(
        self,
        actor: MobileSuit,
        target: MobileSuit,
        reason: str,
        details: str,
        fuzzy_scores: dict | None = None,
    ) -> None:
        """ターゲット選択の理由をログに記録する.

        Args:
            actor: 選択を行った機体
            target: 選択されたターゲット
            reason: 選択理由（戦術名）
            details: 詳細情報（スコア値など）
            fuzzy_scores: ファジィ推論のスコア（reason が "FUZZY" の場合に提供される）
        """
        _tactics_label: dict[str, str] = {
            "CLOSEST": "近距離優先",
            "WEAKEST": "弱体ターゲット優先",
            "STRONGEST": "高脅威ターゲット優先",
            "THREAT": "最大脅威優先",
            "RANDOM": "ランダム選択",
            "SUPPORT": "味方の援護",
            "PROTECT": "護衛",
            "FUZZY": "ファジィ推論",
        }
        actor_name = self._format_actor_name(actor)  # type: ignore[attr-defined]
        label = _tactics_label.get(reason, reason)

        if reason == "CLOSEST":
            # details = "距離: XXXm"
            dist_str = details.replace("距離: ", "").strip()
            try:
                dist_val = float(dist_str.rstrip("m"))
                dist_label = self._get_distance_label(dist_val)  # type: ignore[attr-defined]
            except ValueError:
                dist_label = dist_str
            message = (
                f"{actor_name}は[戦術: {label}]に従い、"
                f"{dist_label}にいる{target.name}をターゲットに捕捉！"
            )
        elif reason == "WEAKEST":
            # details = "HP: XX"
            message = (
                f"{actor_name}は[戦術: {label}]でスキャン。"
                f"{details}の{target.name}を狙い撃ちにする！"
            )
        elif reason == "STRONGEST":
            message = (
                f"{actor_name}は[戦術: {label}]に従い、"
                f"{target.name}（{details}）を最優先ターゲットに設定！"
            )
        elif reason == "THREAT":
            message = (
                f"{actor_name}は[戦術: {label}]で判断し、"
                f"最も危険な{target.name}（{details}）を排除対象に選定！"
            )
        elif reason == "RANDOM":
            message = f"{actor_name}はランダムに{target.name}をターゲットに選択した"
        elif reason in ("SUPPORT", "PROTECT"):
            verb = "味方を援護する" if reason == "SUPPORT" else "護衛対象を守る"
            message = (
                f"{actor_name}は{verb}ため、味方を攻撃している"
                f"{target.name}をターゲットに切り替えた（{details}）"
            )
        elif reason == "FUZZY":
            message = (
                f"{actor_name}は[{label}]で{target.name}を最優先ターゲットに決定"
                f"（{details}）"
            )
        else:
            message = f"{actor_name}がターゲット選択: {target.name} (戦術: {reason}, {details})"

        self.logs.append(  # type: ignore[attr-defined]
            BattleLog(
                timestamp=self.elapsed_time,  # type: ignore[attr-defined]
                actor_id=actor.id,
                action_type="TARGET_SELECTION",
                target_id=target.id,
                message=message,
                position_snapshot=actor.position,
                fuzzy_scores=fuzzy_scores,
            )
        )
