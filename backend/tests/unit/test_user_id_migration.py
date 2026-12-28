"""Clerk User ID の付け替え（migrate_user_id）のテスト."""

from datetime import UTC, datetime

import pytest
from sqlmodel import Session, select

from app.models.models import (
    BattleEntry,
    BattleResult,
    BattleRoom,
    Friendship,
    MobileSuit,
    Pilot,
    Team,
)
from app.services import user_id_migration_service as service
from app.services.user_id_migration_service import (
    UserIdMigrationError,
    migrate_user_id,
)

OLD = "user_old1"
NEW = "user_new1"
OTHER = "user_old12"


def _add_player(session: Session, user_id: str, name: str) -> MobileSuit:
    """パイロット・機体・エントリー・戦績を1つずつ作る."""
    ms = MobileSuit(
        user_id=user_id,
        name="Zaku II",
        max_hp=700,
        current_hp=700,
        armor=40,
        mobility=1.0,
    )
    room = BattleRoom(status="OPEN", scheduled_at=datetime.now(UTC))
    session.add_all([Pilot(user_id=user_id, name=name), ms, room])
    session.commit()
    snapshot = {"user_id": user_id, "name": "Zaku II", "max_hp": 700}
    session.add_all(
        [
            BattleEntry(
                user_id=user_id,
                room_id=room.id,
                mobile_suit_id=ms.id,
                mobile_suit_snapshot=snapshot,
            ),
            BattleResult(
                user_id=user_id,
                win_loss="WIN",
                player_info=snapshot,
                enemies_info=[{"user_id": OLD}, {"user_id": None}],
                ms_snapshot=snapshot,
            ),
        ]
    )
    session.commit()
    return ms


def test_migrate_updates_columns_and_json(session: Session) -> None:
    """カラムと JSON の旧 ID が、すべて新 ID になること."""
    _add_player(session, OLD, "Amuro")
    session.add_all(
        [
            Team(owner_user_id=OLD, name="WB"),
            Friendship(user_id=OTHER, friend_user_id=OLD),
        ]
    )
    session.commit()

    report = migrate_user_id(session, OLD, NEW)
    session.commit()
    session.expire_all()

    assert report.pilot_name == "Amuro"
    assert report.updated == {
        ("pilots", "user_id"): 1,
        ("mobile_suits", "user_id"): 1,
        ("battle_entries", "user_id"): 1,
        ("battle_results", "user_id"): 1,
        ("teams", "owner_user_id"): 1,
        ("friendships", "friend_user_id"): 1,
        ("battle_entries", "mobile_suit_snapshot"): 1,
        ("battle_results", "player_info"): 1,
        ("battle_results", "enemies_info"): 1,
        ("battle_results", "ms_snapshot"): 1,
    }
    assert session.exec(select(Pilot)).one().user_id == NEW
    assert session.exec(select(Friendship)).one().user_id == OTHER
    entry = session.exec(select(BattleEntry)).one()
    assert entry.mobile_suit_snapshot == {
        "user_id": NEW,
        "name": "Zaku II",
        "max_hp": 700,
    }
    result = session.exec(select(BattleResult)).one()
    assert result.enemies_info == [{"user_id": NEW}, {"user_id": None}]


def test_migrate_keeps_other_players(session: Session) -> None:
    """旧 ID が前方一致するだけの別プレイヤーを書き換えないこと."""
    _add_player(session, OLD, "Amuro")
    other_ms = _add_player(session, OTHER, "Char")

    migrate_user_id(session, OLD, NEW)
    session.commit()
    session.expire_all()

    assert session.get(MobileSuit, other_ms.id).user_id == OTHER  # type: ignore[union-attr]
    entry = session.exec(select(BattleEntry).where(BattleEntry.user_id == OTHER)).one()
    assert entry.mobile_suit_snapshot["user_id"] == OTHER


def test_migrate_can_be_reverted(session: Session) -> None:
    """新旧を入れ替えて実行すると、元に戻ること."""
    _add_player(session, OLD, "Amuro")

    forward = migrate_user_id(session, OLD, NEW)
    session.commit()
    backward = migrate_user_id(session, NEW, OLD)
    session.commit()

    assert forward.updated == backward.updated
    assert session.exec(select(Pilot)).one().user_id == OLD


def test_migrate_rejects_new_id_with_data(session: Session) -> None:
    """新 ID のデータが既にあるときは、何も書き換えずに中止すること."""
    _add_player(session, OLD, "Amuro")
    session.add(Team(owner_user_id=NEW, name="WB"))
    session.commit()

    with pytest.raises(UserIdMigrationError, match="teams.owner_user_id"):
        migrate_user_id(session, OLD, NEW)

    assert session.exec(select(Pilot)).one().user_id == OLD


@pytest.mark.parametrize(
    ("old", "new", "message"),
    [
        ("npc-1", NEW, "形式"),
        (OLD, "amuro_ray", "形式"),
        (OLD, OLD, "同じ"),
        (OLD, NEW, "見つかりません"),
    ],
)
def test_migrate_rejects_invalid_input(
    session: Session, old: str, new: str, message: str
) -> None:
    """ID の形式の誤り・同じ ID・存在しない旧 ID を拒否すること."""
    with pytest.raises(UserIdMigrationError, match=message):
        migrate_user_id(session, old, new)


def test_user_id_columns_cover_known_tables() -> None:
    """User ID を持つ既知のカラムが、すべて付け替えの対象になること."""
    columns = {f"{t.name}.{c.name}" for t, c in service._user_id_columns()}

    assert columns >= {
        "pilots.user_id",
        "mobile_suits.user_id",
        "battle_entries.user_id",
        "battle_results.user_id",
        "leaderboards.user_id",
        "friendships.user_id",
        "friendships.friend_user_id",
        "teams.owner_user_id",
        "team_members.user_id",
        "player_weapons.user_id",
        "player_blueprints.user_id",
        "player_technologies.user_id",
    }
