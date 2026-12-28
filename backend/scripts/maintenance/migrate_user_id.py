#!/usr/bin/env python3
"""プレイヤーの Clerk User ID を、別の ID へ付け替えるスクリプト.

既定は書き込まず、付け替える行数を表示する。`--apply` を付けたときだけ書き込む。
Clerk のインスタンスを切り替えるときに使う。手順は
docs/infrastructure/clerk-production-switch.md を参照。

Usage:
    cd backend
    python scripts/maintenance/migrate_user_id.py --old user_xxx --new user_yyy
    python scripts/maintenance/migrate_user_id.py --old user_xxx --new user_yyy --apply
"""

import argparse
import sys
from pathlib import Path

# プロジェクトルートをパスに追加
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from sqlmodel import Session

from app.db import engine
from app.services.user_id_migration_service import (
    UserIdMigrationError,
    UserIdMigrationReport,
    migrate_user_id,
)


def print_report(report: UserIdMigrationReport) -> None:
    """対象のパイロット名と、カラムごとの行数を表示する."""
    print(f"対象のパイロット: {report.pilot_name}")
    for (table, column), count in report.updated.items():
        print(f"  {table}.{column}: {count} 行")


def main() -> None:
    """CLI エントリーポイント."""
    parser = argparse.ArgumentParser(
        description="プレイヤーの Clerk User ID を別の ID へ付け替える。"
    )
    parser.add_argument("--old", required=True, help="今 DB に入っている User ID")
    parser.add_argument("--new", required=True, help="付け替え先の User ID")
    parser.add_argument(
        "--apply", action="store_true", help="書き込む。付けなければ行数の表示のみ"
    )
    parser.add_argument(
        "--yes", "-y", action="store_true", help="--apply の確認プロンプトを省く"
    )
    args = parser.parse_args()

    with Session(engine) as session:
        try:
            report = migrate_user_id(session, args.old, args.new)
        except UserIdMigrationError as e:
            session.rollback()
            sys.exit(f"エラー: {e}")
        print_report(report)

        if not args.apply:
            session.rollback()
            print("\n書き込んでいません。書き込むには --apply を付けてください。")
            return
        if not args.yes:
            answer = input("\nこの内容で書き込みますか？ [y/N]: ")
            if answer.strip().lower() != "y":
                session.rollback()
                print("中止しました。")
                return

        session.commit()
        print("\n書き込みました。")


if __name__ == "__main__":
    main()
