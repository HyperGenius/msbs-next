"""バトル結果の Slack 通知のテスト."""

import json
import logging
from uuid import UUID

import httpx
import pytest
from sqlmodel import Session, SQLModel, create_engine

from app.db import json_serializer
from app.models.models import BattleResult, LootItemDetail, LootKind, Mission
from app.services import battle_notification_service as service

WEBHOOK_URL = "https://hooks.slack.test/services/SECRET"
BASE_URL = "https://game.test"
RESULT_ID = UUID("00000000-0000-0000-0000-000000000001")


@pytest.fixture
def session():
    """インメモリ DB のセッション."""
    engine = create_engine("sqlite:///:memory:", json_serializer=json_serializer)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture
def configured(monkeypatch):
    """通知を有効にする環境変数を設定する."""
    monkeypatch.setenv("BATTLE_RESULT_SLACK_WEBHOOK_URL", WEBHOOK_URL)
    monkeypatch.setenv("BATTLE_RESULT_NOTIFY_USER_IDS", "user_me, user_other")
    monkeypatch.setenv("FRONTEND_BASE_URL", BASE_URL + "/")


@pytest.fixture
def slack(monkeypatch):
    """Slack への通信だけを差し替え、受け取ったリクエストを返す."""
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200)

    _use_transport(monkeypatch, handler)
    return requests


def _use_transport(monkeypatch, handler) -> None:
    client = httpx.Client(transport=httpx.MockTransport(handler))
    monkeypatch.setattr(service.httpx, "post", client.post)


def _result(**over) -> BattleResult:
    fields = {
        "id": RESULT_ID,
        "user_id": "user_me",
        "win_loss": "WIN",
        "kills": 2,
        "player_survived": True,
        "pilot_ms_name": "Zaku II",
        "digest_text": "見事な戦いだった",
    }
    return BattleResult(**(fields | over))


def _loot(name: str, kind: LootKind = LootKind.BLUEPRINT) -> LootItemDetail:
    return LootItemDetail(kind=kind, credits_awarded=0, target_name=name)


def test_message_for_battle_royale():
    """勝敗・機体・戦績・戦利品・一言ログ・リンクが入る."""
    loot = [_loot("グフ"), _loot("ビーム兵器", LootKind.TECH_FRAGMENT)]

    assert service.build_message(_result(), loot, None, BASE_URL) == (
        "【勝利】Zaku II｜撃墜 2・生還"
        "｜戦利品: グフ の設計図、ビーム兵器 の技術断片\n"
        "見事な戦いだった\n"
        f"<{BASE_URL}/history?battle={RESULT_ID}|▶ バトルを見る>"
    )


@pytest.mark.parametrize(
    ("status", "label"),
    [("SUCCESS", "作戦成功"), ("FAILURE", "作戦失敗"), ("DRAW", "作戦 引き分け")],
)
def test_message_for_mission(status, label):
    """作戦では、勝敗の代わりに作戦名と成否を出す."""
    result = _result(mission_id=4, objective_status=status, player_survived=False)

    first_line = service.build_message(result, [], "撤退支援", BASE_URL).split("\n")[0]

    assert first_line == f"【{label}】撤退支援｜Zaku II｜撃墜 2・被撃墜"


def test_message_omits_missing_values():
    """値が無い項目とリンクを省く."""
    result = _result(
        win_loss="DRAW", player_survived=None, pilot_ms_name=None, digest_text=None
    )

    assert service.build_message(result, [], None, "") == "【引き分け】撃墜 2"


def test_message_escapes_slack_control_characters():
    """機体名からメンションを作らせない."""
    message = service.build_message(
        _result(pilot_ms_name="<!channel> & Co"), [], None, ""
    )

    assert "&lt;!channel&gt; &amp; Co" in message


def test_sends_only_target_users(session, configured, slack):
    """対象のユーザーの結果だけを、1バトル1通で送る."""
    session.add(Mission(id=4, name="撤退支援", difficulty=1, description=""))
    results = [
        _result(mission_id=4, objective_status="SUCCESS"),
        _result(id=None, user_id="user_stranger"),
        _result(id=None, user_id=None),
    ]
    for result in results:
        result.id = result.id or UUID(int=100 + results.index(result))
        session.add(result)
    session.commit()

    service.notify_battle_results(session, results)

    assert [str(r.url) for r in slack] == [WEBHOOK_URL]
    text = json.loads(slack[0].content)["text"]
    assert text.startswith("【作戦成功】撤退支援｜Zaku II")
    assert f"{BASE_URL}/history?battle={RESULT_ID}|" in text


def test_transaction_is_closed_while_sending(session, configured, monkeypatch):
    """送信中は、DB のトランザクションを開いたままにしない."""
    in_transaction: list[bool] = []

    def handler(_request: httpx.Request) -> httpx.Response:
        in_transaction.append(session.in_transaction())
        return httpx.Response(200)

    _use_transport(monkeypatch, handler)
    session.add(_result())
    session.commit()
    result = session.get(BattleResult, RESULT_ID)

    service.notify_battle_results(session, [result])

    assert in_transaction == [False]


@pytest.mark.parametrize(
    "missing", ["BATTLE_RESULT_SLACK_WEBHOOK_URL", "BATTLE_RESULT_NOTIFY_USER_IDS"]
)
def test_does_not_send_without_config(session, configured, slack, monkeypatch, missing):
    """Webhook URL か対象のユーザーが未設定なら送らない."""
    monkeypatch.delenv(missing)

    service.notify_battle_results(session, [_result()])

    assert slack == []


def _timeout(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectTimeout(f"timeout: {request.url}", request=request)


@pytest.mark.parametrize("handler", [_timeout, lambda _: httpx.Response(500)])
def test_send_failure_does_not_raise_or_leak_url(
    session, configured, monkeypatch, capsys, caplog, handler
):
    """送信に失敗しても例外を投げず、Webhook URL をログに出さない."""
    caplog.set_level(logging.INFO)
    _use_transport(monkeypatch, handler)

    service.notify_battle_results(session, [_result()])

    captured = capsys.readouterr()
    assert "警告" in captured.out
    assert "SECRET" not in captured.out + captured.err + caplog.text


def test_invalid_webhook_url_does_not_raise(session, configured, monkeypatch, capsys):
    """Webhook URL の書き間違いでもバッチを止めない."""
    monkeypatch.setenv("BATTLE_RESULT_SLACK_WEBHOOK_URL", "https://[SECRET")

    service.notify_battle_results(session, [_result()])

    out = capsys.readouterr().out
    assert "警告" in out
    assert "SECRET" not in out


def test_message_build_failure_does_not_raise(session, configured, slack, monkeypatch):
    """文面を作れなくてもバッチを止めない."""

    def fail(*_args):
        raise RuntimeError("DB error")

    monkeypatch.setattr(service.LootService, "with_names", fail)

    service.notify_battle_results(session, [_result()])

    assert slack == []
