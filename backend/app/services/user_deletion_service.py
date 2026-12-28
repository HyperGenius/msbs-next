"""プレイヤーの DB のデータを削除する."""

from datetime import UTC, datetime

from sqlalchemy import delete, or_
from sqlmodel import Session, SQLModel, col, select

from app.models.models import (
    BattleEntry,
    BattleResult,
    BattleRoom,
    Friendship,
    Leaderboard,
    MobileSuit,
    Pilot,
    PlayerBlueprint,
    PlayerTechnology,
    PlayerWeapon,
    Team,
    TeamMember,
)
from app.services.battle_room_service import BattleRoomService

# user_id だけで消せるテーブル。外部キーで参照する側を先に並べる。
_OWNED_MODELS: tuple[type[SQLModel], ...] = (
    BattleEntry,
    BattleResult,
    PlayerWeapon,
    PlayerBlueprint,
    PlayerTechnology,
    Leaderboard,
    Pilot,
    MobileSuit,
)


class BattleInProgressError(Exception):
    """プレイヤーのエントリーが、バトルの処理を待っている."""


class UserDeletionService:
    """プレイヤーのデータの削除。commit は呼び出し元で行う."""

    @staticmethod
    def delete_user_data(session: Session, user_id: str) -> None:
        """プレイヤーのデータをすべて削除する.

        ほかのプレイヤーの戦績に残るスナップショットと、戦闘ログは残す。

        Raises:
            BattleInProgressError: バトルの処理待ちのエントリーがある場合
        """
        UserDeletionService._ensure_no_battle_in_progress(session, user_id)

        # 作戦のルームは専用なので、エントリーと一緒に消す。
        while (
            found := BattleRoomService.find_open_entry(session, user_id)
        ) is not None:
            BattleRoomService.remove_entry(session, *found)
            session.flush()

        UserDeletionService._delete_teams(session, user_id)
        session.execute(
            delete(Friendship).where(
                or_(
                    col(Friendship.user_id) == user_id,
                    col(Friendship.friend_user_id) == user_id,
                )
            )
        )
        for model in _OWNED_MODELS:
            table = SQLModel.metadata.tables[str(model.__tablename__)]
            session.execute(delete(table).where(table.c.user_id == user_id))

    @staticmethod
    def _ensure_no_battle_in_progress(session: Session, user_id: str) -> None:
        """処理待ちのルームにエントリーがあれば例外を投げる.

        バッチは結果の保存時にパイロットが無いと作り直すため、処理中には消せない。
        """
        waiting = session.exec(
            select(BattleEntry.id)
            .join(BattleRoom, col(BattleEntry.room_id) == col(BattleRoom.id))
            .where(BattleEntry.user_id == user_id, BattleRoom.status == "WAITING")
        ).first()
        if waiting is not None:
            raise BattleInProgressError

    @staticmethod
    def _delete_teams(session: Session, user_id: str) -> None:
        """所有するチームを消し、参加しているチームから抜ける."""
        owned = select(Team.id).where(Team.owner_user_id == user_id)
        session.execute(delete(TeamMember).where(col(TeamMember.team_id).in_(owned)))
        session.execute(delete(Team).where(col(Team.owner_user_id) == user_id))

        joined = session.exec(
            select(Team)
            .join(TeamMember, col(TeamMember.team_id) == col(Team.id))
            .where(TeamMember.user_id == user_id, Team.status == "READY")
        ).all()
        for team in joined:
            team.status = "FORMING"
            team.updated_at = datetime.now(UTC)
            session.add(team)
        session.execute(delete(TeamMember).where(col(TeamMember.user_id) == user_id))
