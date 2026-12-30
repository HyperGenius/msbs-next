"""add_spawn_layout_to_master_theaters.

Revision ID: s4a5b6c7d8e9
Revises: r3f4a5b6c7d8
Create Date: 2026-12-30

Note:
    戦域ごとにバトルロイヤルの配置形式を持たせる。
    SCATTERED は全域に 1 機ずつ、CLUSTERED は数機ずつの集団で置く。
    既存の戦域は SCATTERED にし、ゲリラ戦の舞台である東南アジア密林だけ CLUSTERED にする。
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
    """Add spawn_layout to master_theaters."""
    op.add_column(
        "master_theaters",
        sa.Column(
            "spawn_layout", sa.String(), nullable=False, server_default="SCATTERED"
        ),
    )
    op.execute(
        "UPDATE master_theaters SET spawn_layout = 'CLUSTERED' "
        "WHERE id = 'southeast_asia_jungle'"
    )


def downgrade() -> None:
    """Drop spawn_layout from master_theaters."""
    op.drop_column("master_theaters", "spawn_layout")
