"""Clerk の Backend API を呼び出す."""

import os

import httpx

CLERK_API_BASE_URL = "https://api.clerk.com/v1"
CLERK_API_TIMEOUT_SEC = 10.0


class ClerkServiceError(Exception):
    """Clerk の呼び出しに失敗した."""


def is_configured() -> bool:
    """Backend API を呼ぶためのキーが設定されているか."""
    return bool(os.environ.get("CLERK_SECRET_KEY"))


async def delete_user(user_id: str) -> None:
    """Clerk のユーザーを削除する。既に無ければ成功とみなす.

    Raises:
        ClerkServiceError: 通信に失敗したか、Clerk がエラーを返した場合
    """
    headers = {"Authorization": f"Bearer {os.environ.get('CLERK_SECRET_KEY', '')}"}
    try:
        async with httpx.AsyncClient(timeout=CLERK_API_TIMEOUT_SEC) as client:
            response = await client.delete(
                f"{CLERK_API_BASE_URL}/users/{user_id}", headers=headers
            )
    except httpx.HTTPError as e:
        raise ClerkServiceError(f"Clerk に接続できません: {type(e).__name__}") from e

    if response.status_code != httpx.codes.NOT_FOUND and not response.is_success:
        raise ClerkServiceError(f"Clerk がエラーを返しました: {response.status_code}")
