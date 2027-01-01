"""add_sensor_range_bonus_to_mobile_suits.

Revision ID: t5b6c7d8e9f0
Revises: 8409142d3f70
Create Date: 2027-01-01

Note:
    機体改造「索敵範囲」の値 (%) を持つ。既存の機体は 0（効果なし）になる。
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "t5b6c7d8e9f0"
down_revision: str | Sequence[str] | None = "8409142d3f70"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add sensor_range_bonus column to mobile_suits."""
    op.add_column(
        "mobile_suits",
        sa.Column("sensor_range_bonus", sa.Float(), nullable=False, server_default="0"),
    )


def downgrade() -> None:
    """Drop sensor_range_bonus column from mobile_suits."""
    op.drop_column("mobile_suits", "sensor_range_bonus")
