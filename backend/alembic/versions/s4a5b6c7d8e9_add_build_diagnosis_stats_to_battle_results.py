"""add_build_diagnosis_stats_to_battle_results.

Revision ID: s4a5b6c7d8e9
Revises: r3f4a5b6c7d8
Create Date: 2026-12-30

Note:
    出撃ビルドの診断に使う集計を battle_results に保存する。
    既存の行はバックフィルしない（元の値がログに残っていないため）。
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "s4a5b6c7d8e9"
down_revision: str | Sequence[str] | None = "r3f4a5b6c7d8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add build_diagnosis_stats column to battle_results."""
    op.add_column(
        "battle_results",
        sa.Column("build_diagnosis_stats", sa.JSON(), nullable=True),
    )


def downgrade() -> None:
    """Drop build_diagnosis_stats column from battle_results."""
    op.drop_column("battle_results", "build_diagnosis_stats")
