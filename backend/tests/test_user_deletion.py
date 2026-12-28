"""アカウントの削除とリセットのテスト."""

import uuid
from collections.abc import Generator
from datetime import UTC, datetime
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, func, select

from app.core.auth import get_current_user
from app.models.models import (
    BattleEntry,
    BattleLogRecord,
    BattleResult,
    BattleRoom,
    Friendship,
    Leaderboard,
    MasterBlueprint,
    MasterTechnology,
    Mission,
    MobileSuit,
    Pilot,
    PlayerBlueprint,
    PlayerTechnology,
    PlayerWeapon,
    Season,
    Team,
    TeamMember,
)
from app.services import clerk_service
from main import app

USER = "user_delete1"
OTHER = "user_other1"
PILOT_NAME = "Amuro"


def count_rows_by_column(session: Session, user_id: str) -> dict[str, int]:
    """User ID を持つ全カラムについて、一致する行数を数える."""
    return {
        f"{table.name}.{column.name}": session.execute(
            select(func.count()).select_from(table).where(column == user_id)
        ).scalar_one()
        for table in SQLModel.metadata.sorted_tables
        for column in table.columns
        if column.name.endswith("user_id")
    }


def add_player(
    session: Session, user_id: str, name: str, room_status: str = "OPEN"
) -> uuid.UUID:
    """User ID を持つ全カラムに行を作り、エントリーのルームの ID を返す."""
    ms = MobileSuit(
        user_id=user_id,
        name="Gundam",
        max_hp=1000,
        current_hp=1000,
        armor=50,
        mobility=1.5,
    )
    room = BattleRoom(status=room_status, scheduled_at=datetime.now(UTC))
    done = BattleRoom(status="COMPLETED", scheduled_at=datetime.now(UTC))
    log = BattleLogRecord(logs=[])
    season = Season(name="S", start_date=datetime.now(UTC), end_date=datetime.now(UTC))
    team = Team(owner_user_id=user_id, name="WB")
    session.add_all([ms, room, done, log, season, team])
    session.commit()

    blueprint = session.exec(select(MasterBlueprint)).first()
    technology = session.exec(select(MasterTechnology)).first()
    assert blueprint is not None and technology is not None and season.id is not None
    session.add_all(
        [
            Pilot(user_id=user_id, name=name, active_mobile_suit_id=ms.id),
            PlayerWeapon(
                user_id=user_id,
                master_weapon_id="zaku_mg",
                base_snapshot={},
                equipped_ms_id=ms.id,
                equipped_slot=0,
            ),
            PlayerBlueprint(user_id=user_id, blueprint_id=blueprint.id, source="DROP"),
            PlayerTechnology(user_id=user_id, tech_id=technology.id),
            Leaderboard(season_id=season.id, user_id=user_id, pilot_name=name),
            TeamMember(team_id=team.id, user_id=user_id),
            Friendship(user_id=user_id, friend_user_id="user_friend1"),
            Friendship(user_id="user_friend2", friend_user_id=user_id),
            BattleEntry(
                user_id=user_id,
                room_id=room.id,
                mobile_suit_id=ms.id,
                mobile_suit_snapshot={},
            ),
            BattleResult(
                user_id=user_id, room_id=done.id, battle_log_id=log.id, win_loss="WIN"
            ),
        ]
    )
    session.commit()
    return room.id


@pytest.fixture(name="clerk_delete")
def clerk_delete_fixture(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    """Clerk への通信だけを差し替える."""
    mock = AsyncMock(return_value=httpx.Response(200))
    monkeypatch.setattr(httpx.AsyncClient, "delete", mock)
    return mock


@pytest.fixture(name="login")
def login_fixture(client: TestClient) -> Generator[None, None, None]:
    """USER としてログインした状態にする."""
    app.dependency_overrides[get_current_user] = lambda: USER
    yield
    app.dependency_overrides.pop(get_current_user, None)


def _delete_me(client: TestClient, confirm_name: str = PILOT_NAME) -> httpx.Response:
    return client.request(
        "DELETE", "/api/users/me", json={"confirm_name": confirm_name}
    )


@pytest.mark.usefixtures("login")
def test_delete_removes_all_rows_of_the_user(
    client: TestClient, session: Session, clerk_delete: AsyncMock
) -> None:
    """User ID を持つ全カラムから本人の行が消え、ほかのプレイヤーの行は残ること."""
    add_player(session, USER, PILOT_NAME)
    add_player(session, OTHER, "Char")
    # 0 のカラムがあれば、増えたテーブルが add_player に入っていない。
    assert all(count_rows_by_column(session, USER).values())
    other_before = count_rows_by_column(session, OTHER)

    response = _delete_me(client)

    assert response.status_code == 200
    assert not any(count_rows_by_column(session, USER).values())
    assert count_rows_by_column(session, OTHER) == other_before
    assert len(session.exec(select(BattleLogRecord)).all()) == 2
    clerk_delete.assert_awaited_once()
    assert clerk_delete.await_args is not None
    assert clerk_delete.await_args.args[0].endswith(f"/users/{USER}")


@pytest.mark.usefixtures("login")
def test_reset_removes_all_rows_but_keeps_login(
    client: TestClient, session: Session, clerk_delete: AsyncMock
) -> None:
    """リセットは DB の行をすべて消し、Clerk のユーザーは残すこと."""
    add_player(session, USER, PILOT_NAME)

    response = client.delete("/api/pilots/me")

    assert response.status_code == 200
    assert not any(count_rows_by_column(session, USER).values())
    clerk_delete.assert_not_awaited()


@pytest.mark.usefixtures("login")
def test_delete_rejects_wrong_name(
    client: TestClient, session: Session, clerk_delete: AsyncMock
) -> None:
    """確認用のパイロット名が違えば、何も消さないこと."""
    add_player(session, USER, PILOT_NAME)
    before = count_rows_by_column(session, USER)

    assert _delete_me(client, "Char").status_code == 400

    assert count_rows_by_column(session, USER) == before
    clerk_delete.assert_not_awaited()


@pytest.mark.usefixtures("login")
@pytest.mark.parametrize("path", ["/api/users/me", "/api/pilots/me"])
def test_rejects_while_battle_is_processed(
    client: TestClient, session: Session, clerk_delete: AsyncMock, path: str
) -> None:
    """バトルの処理待ちのエントリーがあれば、何も消さないこと."""
    add_player(session, USER, PILOT_NAME, room_status="WAITING")
    before = count_rows_by_column(session, USER)

    response = client.request("DELETE", path, json={"confirm_name": PILOT_NAME})

    assert response.status_code == 409
    assert count_rows_by_column(session, USER) == before
    clerk_delete.assert_not_awaited()


@pytest.mark.usefixtures("login")
@pytest.mark.parametrize(
    "failure", [httpx.Response(500), httpx.ConnectError("no route")]
)
def test_delete_can_be_retried_after_clerk_failure(
    client: TestClient,
    session: Session,
    clerk_delete: AsyncMock,
    failure: httpx.Response | Exception,
) -> None:
    """Clerk の削除に失敗しても、もう一度呼ぶと完了すること."""
    add_player(session, USER, PILOT_NAME)
    clerk_delete.side_effect = [failure, httpx.Response(200)]

    assert _delete_me(client).status_code == 502
    assert not any(count_rows_by_column(session, USER).values())
    assert _delete_me(client).status_code == 200


@pytest.mark.usefixtures("login")
def test_delete_without_pilot(client: TestClient, clerk_delete: AsyncMock) -> None:
    """パイロット未登録でも削除でき、Clerk に既にいなくても成功すること."""
    clerk_delete.return_value = httpx.Response(404)

    assert _delete_me(client, "").status_code == 200


@pytest.mark.usefixtures("login")
def test_delete_requires_clerk_key(
    client: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Clerk のキーが無ければ、DB を消す前に断ること."""
    add_player(session, USER, PILOT_NAME)
    before = count_rows_by_column(session, USER)
    monkeypatch.delenv("CLERK_SECRET_KEY")

    assert not clerk_service.is_configured()
    assert _delete_me(client).status_code == 503
    assert count_rows_by_column(session, USER) == before


def test_delete_requires_login(client: TestClient) -> None:
    """未ログインなら 401 を返すこと."""
    assert _delete_me(client).status_code == 401


@pytest.mark.usefixtures("login", "clerk_delete")
def test_delete_leaves_joined_team_and_mission_room(
    client: TestClient, session: Session
) -> None:
    """参加中のチームは準備中に戻し、作戦の専用ルームは消すこと."""
    mission = Mission(name="M", difficulty=1, description="", enemy_config={})
    team = Team(owner_user_id=OTHER, name="Zeon", status="READY")
    session.add_all([mission, team])
    session.commit()
    room_id = add_player(session, USER, PILOT_NAME)
    room = session.get(BattleRoom, room_id)
    assert room is not None
    room.mission_id = mission.id
    session.add_all([room, TeamMember(team_id=team.id, user_id=USER, is_ready=True)])
    session.commit()

    assert _delete_me(client).status_code == 200

    session.expire_all()
    assert session.get(BattleRoom, room_id) is None
    remaining = session.get(Team, team.id)
    assert remaining is not None and remaining.status == "FORMING"
