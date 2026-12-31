"""機体マスターの値を作成済みの機体へ反映する管理 API のテスト."""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import attributes
from sqlmodel import Session

from app.db import get_session
from app.models.models import MasterMobileSuit, MobileSuit
from main import app

ADMIN_KEY = "test_admin_key_12345"
HEADERS = {"X-API-Key": ADMIN_KEY}
MASTER_ID = "zaku_ii"
OTHER_MASTER_ID = "gm"
PREVIEW_URL = f"/api/admin/mobile-suits/{MASTER_ID}/sync-preview"
SYNC_URL = f"/api/admin/mobile-suits/{MASTER_ID}/sync"

MASTER_VALUES = {
    "max_en": 200,
    "en_recovery": 2,
    "max_speed": 80.0,
    "sensor_range": 750.0,
}


@pytest.fixture(name="client")
def client_fixture(
    session: Session, monkeypatch: pytest.MonkeyPatch
) -> Iterator[TestClient]:
    """管理 API のクライアント."""
    monkeypatch.setenv("ADMIN_API_KEY", ADMIN_KEY)
    app.dependency_overrides[get_session] = lambda: session
    yield TestClient(app)
    app.dependency_overrides.clear()


def _create_ms(session: Session, user_id: str | None, master_id: str) -> MobileSuit:
    ms = MobileSuit(
        **{**MASTER_VALUES, "en_recovery": 30},
        user_id=user_id,
        name="Test Suit",
        max_hp=800,
        current_hp=800,
        master_mobile_suit_id=master_id,
    )
    session.add(ms)
    session.commit()
    session.refresh(ms)
    return ms


@pytest.fixture(name="suits")
def suits_fixture(session: Session) -> dict[str, MobileSuit]:
    """機体マスターと en_recovery だけが違う機体."""
    for master_id in (MASTER_ID, OTHER_MASTER_ID):
        master = session.get(MasterMobileSuit, master_id)
        assert master is not None
        master.specs = {**master.specs, **MASTER_VALUES}
        attributes.flag_modified(master, "specs")
        session.add(master)
    session.commit()
    return {
        "player": _create_ms(session, "sync_user_1", MASTER_ID),
        "player_2": _create_ms(session, "sync_user_2", MASTER_ID),
        "npc": _create_ms(session, "npc-0123456789abcdef", MASTER_ID),
        "ace_copy": _create_ms(session, None, MASTER_ID),
        "other_master": _create_ms(session, "sync_user_1", OTHER_MASTER_ID),
    }


def _en_recoveries(session: Session, suits: dict[str, MobileSuit]) -> dict[str, int]:
    session.expire_all()
    return {key: ms.en_recovery for key, ms in suits.items()}


EXPECTED = {
    "changes": [{"field": "en_recovery", "old": 30, "new": 2, "count": 2}],
    "updated_count": 2,
    "npc_changes": [],
    "npc_updated_count": 0,
}
EXPECTED_WITH_NPC = {
    **EXPECTED,
    "npc_changes": [{"field": "en_recovery", "old": 30, "new": 2, "count": 1}],
    "npc_updated_count": 1,
}


def test_preview_returns_changes_without_writing(
    client: TestClient, session: Session, suits: dict[str, MobileSuit]
) -> None:
    """差分の確認では、プレイヤー機の差分だけを返し、DB を変えない."""
    res = client.get(PREVIEW_URL, headers=HEADERS)

    assert res.status_code == 200
    assert res.json() == EXPECTED
    assert set(_en_recoveries(session, suits).values()) == {30}


def test_sync_updates_only_player_suits_of_the_master(
    client: TestClient, session: Session, suits: dict[str, MobileSuit]
) -> None:
    """NPC 機・エース機・ほかの機体マスターの機体は変えない."""
    res = client.post(SYNC_URL, headers=HEADERS)

    assert res.status_code == 200
    assert res.json() == EXPECTED
    assert _en_recoveries(session, suits) == {
        "player": 2,
        "player_2": 2,
        "npc": 30,
        "ace_copy": 30,
        "other_master": 30,
    }


def test_sync_twice_reports_no_changes(
    client: TestClient, suits: dict[str, MobileSuit]
) -> None:
    """NPC 機に差分が残っていても、変更なしとして返す."""
    client.post(SYNC_URL, headers=HEADERS)

    for res in (
        client.get(PREVIEW_URL, headers=HEADERS),
        client.post(SYNC_URL, headers=HEADERS),
    ):
        assert res.json() == {
            "changes": [],
            "updated_count": 0,
            "npc_changes": [],
            "npc_updated_count": 0,
        }


def test_include_npc_separates_and_updates_npc_suits(
    client: TestClient, session: Session, suits: dict[str, MobileSuit]
) -> None:
    """include_npc を付けると、NPC 機の差分を分けて返し、反映で NPC 機も変える."""
    params = {"include_npc": "true"}

    preview = client.get(PREVIEW_URL, headers=HEADERS, params=params)
    assert preview.json() == EXPECTED_WITH_NPC
    assert set(_en_recoveries(session, suits).values()) == {30}

    res = client.post(SYNC_URL, headers=HEADERS, params=params)
    assert res.json() == EXPECTED_WITH_NPC
    assert _en_recoveries(session, suits) == {
        "player": 2,
        "player_2": 2,
        "npc": 2,
        "ace_copy": 30,
        "other_master": 30,
    }


@pytest.mark.parametrize(
    ("method", "action"), [("GET", "sync-preview"), ("POST", "sync")]
)
def test_unknown_master_and_invalid_key(
    client: TestClient, method: str, action: str
) -> None:
    """機体マスターが無ければ 404、API キーが違えば 401 を返す."""
    base = "/api/admin/mobile-suits"
    missing = client.request(method, f"{base}/no_such_ms/{action}", headers=HEADERS)
    assert missing.status_code == 404

    denied = client.request(
        method, f"{base}/{MASTER_ID}/{action}", headers={"X-API-Key": "wrong"}
    )
    assert denied.status_code == 401
