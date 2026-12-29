#!/usr/bin/env python3
"""保存済みの自動生成 NPC の Heat Hawk を、格闘武器に直すスクリプト.

既定は読み取りのみで、直す件数を表示する。`--apply` を付けたときだけ書き込む。
何度実行しても結果は同じで、格闘武器になっている Heat Hawk は更新しない。

Usage:
    cd backend
    python scripts/maintenance/backfill_npc_heat_hawk.py          # 直す件数を表示
    python scripts/maintenance/backfill_npc_heat_hawk.py --apply
"""

import argparse
import sys
from pathlib import Path

# プロジェクトルートをパスに追加
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from sqlmodel import Session

from app.db import engine
from app.services.npc_heat_hawk_backfill_service import backfill_npc_heat_hawk


def main() -> None:
    """CLI エントリーポイント."""
    parser = argparse.ArgumentParser(
        description="保存済みの自動生成 NPC の Heat Hawk を、格闘武器に直す。"
    )
    parser.add_argument(
        "--apply", action="store_true", help="書き込む。付けなければ件数の表示のみ"
    )
    parser.add_argument(
        "--yes", "-y", action="store_true", help="--apply の確認プロンプトを省く"
    )
    args = parser.parse_args()

    with Session(engine) as session:
        report = backfill_npc_heat_hawk(session)
        if report.has_changes:
            print(
                f"== mobile_suits.weapons（{report.suits} 行）\n"
                f"  Heat Hawk: 射撃武器 → 格闘武器 ({report.weapons}件)"
            )
        else:
            print("変更なし")

        if not args.apply:
            session.rollback()
            print(
                "\n読み取りのみで実行しました。書き込むには --apply を付けてください。"
            )
            return
        if not report.has_changes:
            session.rollback()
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
