"""プレイヤーの Clerk User ID を、別の ID へ付け替える.

Clerk のインスタンスを替えると、同じ人でも User ID が変わる。
DB に保存した旧 ID を新 ID に書き換え、パイロットや機体を引き継ぐ。
"""

import re
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import JSON, Column, String, Table, cast, func, select, update
from sqlmodel import Session, SQLModel

from app.models.models import Pilot

USER_ID_COLUMN_SUFFIX = "user_id"

# 行が大きく、読み出すと転送量がかさむ。戦闘ログに User ID は入らない。
JSON_SCAN_EXCLUDED_TABLES = frozenset({"battle_logs"})

_CLERK_USER_ID_PATTERN = re.compile(r"user_[0-9A-Za-z]+")


class UserIdMigrationError(ValueError):
    """付け替えを始められない入力や DB の状態."""


@dataclass
class UserIdMigrationReport:
    """付け替える（付け替えた）行数の集計."""

    pilot_name: str
    # (テーブル名, カラム名) → 行数
    updated: Counter[tuple[str, str]] = field(default_factory=Counter)


def _user_id_columns() -> Iterator[tuple[Table, Column[Any]]]:
    """User ID を持つカラムを、モデル定義から列挙する."""
    for table in SQLModel.metadata.sorted_tables:
        for column in table.columns:
            if column.name.endswith(USER_ID_COLUMN_SUFFIX):
                yield table, column


def _json_columns() -> Iterator[tuple[Table, Column[Any]]]:
    """User ID が入りうる JSON カラムを、モデル定義から列挙する."""
    for table in SQLModel.metadata.sorted_tables:
        if table.name in JSON_SCAN_EXCLUDED_TABLES:
            continue
        for column in table.columns:
            if isinstance(column.type, JSON):
                yield table, column


def _replace_value(value: Any, old: str, new: str) -> Any:
    """JSON の値のうち、旧 ID と完全に一致する文字列だけを新 ID に替える."""
    if isinstance(value, dict):
        return {k: _replace_value(v, old, new) for k, v in value.items()}
    if isinstance(value, list):
        return [_replace_value(v, old, new) for v in value]
    return new if value == old else value


def _validate(session: Session, old: str, new: str) -> str:
    """付け替えてよい状態かを確かめ、対象のパイロット名を返す."""
    for user_id in (old, new):
        if not _CLERK_USER_ID_PATTERN.fullmatch(user_id):
            raise UserIdMigrationError(f"Clerk User ID の形式ではありません: {user_id}")
    if old == new:
        raise UserIdMigrationError("旧 ID と新 ID が同じです。")

    # 新 ID に既存の行があると、2人分のデータが混ざり、元へ戻せなくなる。
    for table, column in _user_id_columns():
        count = session.execute(
            select(func.count()).select_from(table).where(column == new)
        ).scalar_one()
        if count:
            raise UserIdMigrationError(
                f"新 ID のデータが既にあります: {table.name}.{column.name}（{count} 行）"
            )

    pilot_table = SQLModel.metadata.tables[str(Pilot.__tablename__)]
    pilot_name = session.execute(
        select(pilot_table.c.name).where(pilot_table.c.user_id == old)
    ).scalar_one_or_none()
    if pilot_name is None:
        raise UserIdMigrationError(f"旧 ID のパイロットが見つかりません: {old}")
    return str(pilot_name)


def migrate_user_id(session: Session, old: str, new: str) -> UserIdMigrationReport:
    """旧 ID を新 ID に付け替え、テーブルごとの行数を返す.

    commit はしない。呼び出し元が結果を見て commit か rollback を選ぶ。

    Raises:
        UserIdMigrationError: ID の形式が不正、旧 ID のパイロットが無い、
            または新 ID のデータが既にある場合
    """
    report = UserIdMigrationReport(pilot_name=_validate(session, old, new))

    for table, column in _user_id_columns():
        result = session.execute(
            update(table).where(column == old).values({column.name: new})
        )
        if result.rowcount:  # type: ignore[attr-defined]
            report.updated[(table.name, column.name)] = result.rowcount  # type: ignore[attr-defined]

    for table, column in _json_columns():
        primary_key = list(table.primary_key.columns)
        rows = session.execute(
            select(*primary_key, column).where(
                cast(column, String).contains(f'"{old}"', autoescape=True)
            )
        ).all()
        for *key, value in rows:
            session.execute(
                update(table)
                .where(*(pk == k for pk, k in zip(primary_key, key, strict=True)))
                .values({column.name: _replace_value(value, old, new)})
            )
        if rows:
            report.updated[(table.name, column.name)] = len(rows)

    return report
