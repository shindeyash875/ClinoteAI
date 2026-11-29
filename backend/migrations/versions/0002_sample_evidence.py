"""Persist selected fictional dictation for a case."""

import sqlalchemy as sa
from alembic import op

revision = "0002_sample_evidence"
down_revision = "0001_foundation"


def upgrade() -> None:
    op.create_table(
        "sample_dictations",
        sa.Column("case_id", sa.Uuid(), sa.ForeignKey("cases.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("fixture_id", sa.String(40), nullable=False),
        sa.Column("recording_id", sa.Uuid(), nullable=False, unique=True),
    )


def downgrade() -> None:
    op.drop_table("sample_dictations")
