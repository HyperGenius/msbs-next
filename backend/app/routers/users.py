"""アカウントのAPIルーター."""

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlmodel import Session, select

from app.core.auth import get_current_user
from app.db import get_session
from app.models.models import Pilot
from app.services import clerk_service
from app.services.user_deletion_service import (
    BattleInProgressError,
    UserDeletionService,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/users", tags=["users"])


class DeleteUserRequest(BaseModel):
    """アカウント削除リクエスト."""

    confirm_name: str = ""
    """誤操作を防ぐための確認。パイロットがいれば、その名前と一致させる。"""


class DeleteUserResponse(BaseModel):
    """アカウント削除レスポンス."""

    message: str


@router.delete("/me", response_model=DeleteUserResponse)
async def delete_my_user(
    request: DeleteUserRequest,
    session: Session = Depends(get_session),
    user_id: str = Depends(get_current_user),
) -> DeleteUserResponse:
    """ログイン中のユーザーを、ゲームのデータと Clerk の両方から削除する.

    Clerk の削除に失敗したときは、もう一度呼ぶと残りを削除する。
    """
    if not clerk_service.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="アカウント削除は現在利用できません",
        )

    pilot = session.exec(select(Pilot).where(Pilot.user_id == user_id)).first()
    if pilot is not None and request.confirm_name != pilot.name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="確認用のパイロット名が一致しません",
        )

    try:
        UserDeletionService.delete_user_data(session, user_id)
    except BattleInProgressError as e:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="バトルの処理中は削除できません。終わってからやり直してください",
        ) from e
    # Clerk を先に消すと、DB の削除に失敗したとき本人がログインしてやり直せない。
    session.commit()

    try:
        await clerk_service.delete_user(user_id)
    except clerk_service.ClerkServiceError as e:
        logger.exception("Clerk のユーザーを削除できませんでした: %s", user_id)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="ログイン情報を削除できませんでした。もう一度お試しください",
        ) from e

    return DeleteUserResponse(message="アカウントを削除しました。")
