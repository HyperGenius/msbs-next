#!/usr/bin/env python3
"""射撃武器の射程と、機体の索敵範囲・最高速度を、決めた値に変えるスクリプト.

武器マスター・機体マスター・エース機・自動生成の NPC を変え、所有済みの武器と機体へ同期する。
値の表は `app/services/engagement_range_update_service.py` にある。
既定は読み取りのみで、変わる値を表示する。`--apply` を付けたときだけ書き込む。

Usage:
    cd backend
    python scripts/maintenance/update_engagement_ranges.py          # 変わる値を表示
    python scripts/maintenance/update_engagement_ranges.py --apply
"""

import argparse
import sys
from collections import Counter
from pathlib import Path

# プロジェクトルートをパスに追加
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from sqlmodel import Session

from app.db import engine
from app.services.engagement_range_update_service import (
    EngagementRangeUpdateReport,
    update_engagement_ranges,
)


def _print_changes(title: str, changes: Counter) -> None:
    print(f"\n== {title}")
    if not changes:
        print("  変更なし")
    for (target, item_id, name, old, new), count in sorted(changes.items()):
        print(f"  {target} / {item_id} / {name}: {old} → {new} ({count}件)")


def print_report(report: EngagementRangeUpdateReport) -> None:
    """変わる値を、マスターと同期先に分けて表示する."""
    if report.missing_ids:
        print(f"DB に無いため飛ばした ID: {', '.join(report.missing_ids)}")
    _print_changes("マスターと自動生成のNPC", report.changes)
    _print_changes("所有済みの武器への同期", report.weapon_sync.changes)
    _print_changes("所有済みの機体への同期", report.suit_sync.changes)


def main() -> None:
    """CLI エントリーポイント."""
    parser = argparse.ArgumentParser(
        description="射撃武器の射程と、機体の索敵範囲・最高速度を、決めた値に変える。"
    )
    parser.add_argument(
        "--apply", action="store_true", help="書き込む。付けなければ差分の表示のみ"
    )
    parser.add_argument(
        "--yes", "-y", action="store_true", help="--apply の確認プロンプトを省く"
    )
    args = parser.parse_args()

    with Session(engine) as session:
        report = update_engagement_ranges(session)
        print_report(report)

        if not args.apply:
            session.rollback()
            print(
                "\n差分の表示のみで実行しました。書き込むには --apply を付けてください。"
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
