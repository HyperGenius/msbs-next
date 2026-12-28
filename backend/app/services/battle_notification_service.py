"""定期バトルの結果を Slack に通知するサービス."""

import logging
import os
from collections.abc import Sequence
from dataclasses import dataclass

import httpx
from sqlmodel import Session, col, select

from app.engine.objectives import ObjectiveStatus
from app.models.models import BattleResult, LootItemDetail, LootKind, Mission
from app.services.loot_service import LootService

SLACK_TIMEOUT_SEC = 5.0

# httpx は INFO でリクエスト先の URL を出す。Webhook URL は秘密情報なので止める。
logging.getLogger("httpx").setLevel(logging.WARNING)

_WIN_LOSS_LABELS = {"WIN": "勝利", "LOSE": "敗北", "DRAW": "引き分け"}
_OBJECTIVE_LABELS: dict[str, str] = {
    ObjectiveStatus.SUCCESS: "作戦成功",
    ObjectiveStatus.FAILURE: "作戦失敗",
    ObjectiveStatus.DRAW: "作戦 引き分け",
}


@dataclass(frozen=True)
class NotificationConfig:
    """通知の設定."""

    webhook_url: str
    user_ids: frozenset[str]
    frontend_base_url: str

    @classmethod
    def from_env(cls) -> "NotificationConfig":
        """環境変数から読み込む."""
        user_ids = os.environ.get("BATTLE_RESULT_NOTIFY_USER_IDS", "").split(",")
        return cls(
            webhook_url=os.environ.get("BATTLE_RESULT_SLACK_WEBHOOK_URL", "").strip(),
            user_ids=frozenset(uid.strip() for uid in user_ids if uid.strip()),
            frontend_base_url=os.environ.get("FRONTEND_BASE_URL", "")
            .strip()
            .rstrip("/"),
        )


def notify_battle_results(session: Session, results: Sequence[BattleResult]) -> None:
    """通知対象のユーザーの結果を、1バトル1通で送る.

    失敗しても例外を投げない。通知のためにバッチを止めないため。

    Args:
        session: データベースセッション
        results: コミット済みのバトル結果
    """
    config = NotificationConfig.from_env()
    if not config.webhook_url:
        return
    if not config.user_ids:
        print("  警告: BATTLE_RESULT_NOTIFY_USER_IDS が未設定のため通知しません")
        return

    try:
        targets = [r for r in results if r.user_id in config.user_ids]
        messages = _build_messages(session, targets, config.frontend_base_url)
        # 送信中にトランザクションを開いたままにしないため、読み取りを終える。
        session.commit()
    except Exception as e:
        session.rollback()
        print(f"  警告: 通知の文面を作れませんでした: {type(e).__name__}: {e}")
        return

    for message in messages:
        _send(config.webhook_url, message)


def build_message(
    result: BattleResult,
    loot: Sequence[LootItemDetail],
    mission_name: str | None,
    frontend_base_url: str,
) -> str:
    """Slack の mrkdwn 形式で、結果1件の文面を作る. 値が無い項目は省く."""
    parts: list[str | None] = []
    if result.mission_id is not None and result.objective_status:
        label = _OBJECTIVE_LABELS.get(result.objective_status, result.objective_status)
        parts.append(mission_name or f"作戦 {result.mission_id}")
    else:
        label = _WIN_LOSS_LABELS.get(result.win_loss, result.win_loss)
    parts.append(result.pilot_ms_name)

    record = f"撃墜 {result.kills}"
    if result.player_survived is not None:
        record += "・生還" if result.player_survived else "・被撃墜"
    parts.append(record)
    if loot:
        parts.append("戦利品: " + "、".join(_loot_label(item) for item in loot))

    lines = [f"【{label}】" + _escape("｜".join(part for part in parts if part))]
    if result.digest_text:
        lines.append(_escape(result.digest_text))
    if frontend_base_url:
        url = f"{frontend_base_url}/history?battle={result.id}"
        lines.append(f"<{url}|▶ バトルを見る>")
    return "\n".join(lines)


def _build_messages(
    session: Session, results: Sequence[BattleResult], frontend_base_url: str
) -> list[str]:
    if not results:
        return []
    mission_ids = {r.mission_id for r in results if r.mission_id is not None}
    mission_names: dict[int | None, str] = {}
    if mission_ids:
        missions = session.exec(select(Mission).where(col(Mission.id).in_(mission_ids)))
        mission_names = {mission.id: mission.name for mission in missions}
    loots = LootService.with_names(session, [r.loot for r in results])
    return [
        build_message(
            result, loot or [], mission_names.get(result.mission_id), frontend_base_url
        )
        for result, loot in zip(results, loots, strict=True)
    ]


def _loot_label(item: LootItemDetail) -> str:
    kind = "技術断片" if item.kind == LootKind.TECH_FRAGMENT else "設計図"
    return f"{item.target_name} の{kind}"


def _escape(text: str) -> str:
    """Slack の制御文字をエスケープする. 機体名からメンションを作らせないため."""
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _send(webhook_url: str, message: str) -> None:
    # 例外の本文には Webhook URL が入ることがある。型名だけを出す。
    try:
        response = httpx.post(
            webhook_url,
            json={"text": message, "unfurl_links": False},
            timeout=SLACK_TIMEOUT_SEC,
        )
    except (httpx.HTTPError, httpx.InvalidURL) as e:
        print(f"  警告: Slack に通知できませんでした: {type(e).__name__}")
        return
    if response.is_success:
        print("  バトル結果を Slack に通知しました")
    else:
        print(f"  警告: Slack がエラーを返しました: {response.status_code}")
