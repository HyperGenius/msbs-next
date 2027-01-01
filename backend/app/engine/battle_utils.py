# backend/app/engine/battle_utils.py
"""戦闘ユーティリティ: フォーマット・チャッター関数群のミックスイン."""

import random
from typing import TYPE_CHECKING, Any

from app.core.npc_data import BATTLE_CHATTER
from app.models.models import BattleLog, MobileSuit, Weapon

if TYPE_CHECKING:
    from app.models.models import Obstacle


def serialize_obstacles(obstacles: "list[Obstacle]") -> list[dict[str, Any]] | None:
    """障害物リストを BattleResult.obstacles_info / BattleResponse 用に変換する.

    `BattleResult` の生成箇所は main.py（即時実行）と run_batch.py（バッチ実行）の
    2箇所あり、どちらも同じ変換ロジックを必要とするため共通化している。

    Args:
        obstacles: BattleSimulator.obstacles

    Returns:
        障害物が無い場合は None（DB上は NULL として保存される）
    """
    if not obstacles:
        return None
    return [
        {
            "obstacle_id": obs.obstacle_id,
            "position": {"x": obs.position.x, "y": obs.position.y, "z": obs.position.z},
            "radius": obs.radius,
            "height": obs.height,
        }
        for obs in obstacles
    ]


def boosted_sensor_range(unit: MobileSuit) -> float:
    """機体の改造を含む索敵範囲 (m) を返す. 環境とミノフスキー濃度の倍率は含まない."""
    return unit.sensor_range * (1.0 + unit.sensor_range_bonus / 100.0)


def is_melee_weapon(weapon: Weapon) -> bool:
    """格闘武器かを返す. `weapon_type` と `is_melee` のどちらかで判定する."""
    return (
        getattr(weapon, "weapon_type", "RANGED") == "MELEE"
        or getattr(weapon, "is_melee", False) is True
    )


def en_log_details(current_en: float) -> dict[str, int]:
    """EN 消費ログの `details` に載せる EN 残量を返す.

    EN 残量は EN を消費したログにだけ記録する。
    全ログに載せるとログサイズが増えるためである。
    フロントエンドは記録の間の値を `en_recovery` から補間する。
    """
    return {"en": round(current_en)}


# 旧形式のログから除くデバッグ専用フィールドのセット
_BATTLE_LOG_DEBUG_FIELDS: frozenset[str] = frozenset(
    {"fuzzy_scores", "minovsky_hit_multiplier", "diagnosis"}
)


def strip_debug_fields(logs: list[BattleLog]) -> list[dict[str, Any]]:
    """バトルログからデバッグ用フィールドを除去した dict リストを返す.

    旧形式（`replay_version` の無い形式）のログになる。新しい戦闘の保存・配信は
    `app/engine/replay_log.py` の `to_replay_logs()` の形式を使う。
    旧形式との比較（サイズの計測・表示の一致の確認）に使う。

    Args:
        logs: 除去対象のバトルログリスト

    Returns:
        デバッグフィールド（fuzzy_scores 等）を除いた BattleLog 相当の dict リスト
    """
    return [
        {k: v for k, v in log.model_dump().items() if k not in _BATTLE_LOG_DEBUG_FIELDS}
        for log in logs
    ]


class BattleUtilsMixin:
    """戦闘ユーティリティメソッドのミックスイン.

    フォーマット・チャッター・ラベル変換などのピュアな補助関数群を提供する。
    """

    def _generate_chatter(self, unit: MobileSuit, chatter_type: str) -> str | None:
        """NPCのセリフを生成する.

        Args:
            unit: ユニット
            chatter_type: セリフの種類 (attack/hit/destroyed/miss/disengage/clash)

        Returns:
            str | None: セリフ。NPCでない場合や確率で発言しない場合はNone
        """
        # NPCでない場合はセリフなし
        if not unit.personality:
            return None

        # 30%の確率でセリフを発言
        if random.random() > 0.3:
            return None

        # 性格に応じたセリフを取得
        personality = unit.personality
        if personality in BATTLE_CHATTER:
            chatter_list = BATTLE_CHATTER[personality].get(chatter_type, [])
            if chatter_list:
                return random.choice(chatter_list)

        return None

    @staticmethod
    def _chatter_fields(
        *candidates: tuple[MobileSuit, str | None],
    ) -> dict[str, Any]:
        """ログに載せるセリフと話し手を返す.

        Args:
            candidates: (話し手, セリフ) の組。先頭から見て、セリフのある最初の組を使う。

        Returns:
            `BattleLog` に渡す chatter と chatter_actor_id。誰も話していなければ空
        """
        for speaker, chatter in candidates:
            if chatter:
                return {"chatter": chatter, "chatter_actor_id": speaker.id}
        return {}

    def _format_actor_name(
        self, actor: MobileSuit, viewer_team_id: str | None = None
    ) -> str:
        """パイロット名付きの機体名を返す.

        Args:
            actor: 機体
            viewer_team_id: 視点チームID。指定された場合、そのチームから未索敵の機体は
                            「UNKNOWN機」と表示する。省略時はアクターが敵チームなら
                            プレイヤーチーム視点で自動判定する。

        Returns:
            - 未索敵の敵: 「UNKNOWN機」
            - パイロット名がある場合: 「[パイロット名]のMS名」
            - パイロット名がない場合: 「MS名」
        """
        # 索敵チェック: 視点チームIDを決定
        effective_viewer = viewer_team_id
        if effective_viewer is None and actor.team_id != self.player.team_id:  # type: ignore[attr-defined]
            # アクターが敵チームの場合、プレイヤー視点で索敵判定を行う
            effective_viewer = self.player.team_id  # type: ignore[attr-defined]

        if effective_viewer and actor.id not in self.team_detected_units.get(  # type: ignore[attr-defined]
            effective_viewer, set()
        ):
            return "UNKNOWN機"

        pilot_name = getattr(actor, "pilot_name", None)
        if pilot_name:
            return f"[{pilot_name}]の{actor.name}"
        return actor.name

    def _get_distance_label(self, distance: float) -> str:
        """距離を日本語ラベルに変換する.

        Args:
            distance: 距離(m)

        Returns:
            近距離 / 中距離 / 遠距離
        """
        if distance <= 200:
            return "近距離"
        if distance <= 400:
            return "中距離"
        return "遠距離"

    def _get_damage_description(self, damage: int, target: MobileSuit) -> str:
        """HP割合に基づくダメージ表現を返す.

        Args:
            damage: ダメージ量
            target: 攻撃対象

        Returns:
            致命的なヒット / 手痛いダメージ / ダメージ / 軽微なダメージ
        """
        ratio = damage / max(1, target.max_hp)
        if ratio >= 0.20:
            return "致命的なヒット"
        if ratio >= 0.10:
            return "手痛いダメージ"
        if ratio >= 0.05:
            return "ダメージ"
        return "軽微なダメージ"

    def _get_hp_status_comment(self, target: MobileSuit) -> str:
        """ダメージ後のHP残量に応じた状況コメントを返す.

        Args:
            target: 攻撃対象

        Returns:
            HP残量に応じた状況コメント（余裕がある場合は空文字）
        """
        ratio = target.current_hp / max(1, target.max_hp)
        if ratio <= 0.10:
            return " — 大破寸前...！（残りHP僅少）"
        if ratio <= 0.20:
            return " — 機体が限界に近い！"
        if ratio <= 0.50:
            return " — 戦闘継続能力が低下"
        return ""
