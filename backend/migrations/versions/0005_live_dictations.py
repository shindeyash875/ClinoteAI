"""Persist private live source audio and its draft."""

import sqlalchemy as sa
from alembic import op

revision = "0005_live_dictations"
down_revision = "0004_sample_reports"


def upgrade():
    op.add_column("sample_corrections", sa.Column("source_audio", sa.LargeBinary()))
    op.add_column("sample_corrections", sa.Column("raw_input", sa.String(12000)))
    op.create_table(
        "live_dictations",
        sa.Column("case_id", sa.Uuid(), sa.ForeignKey("cases.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("recording_id", sa.Uuid(), nullable=False, unique=True),
        sa.Column("audio", sa.LargeBinary(), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
        sa.Column("approved_at", sa.DateTime(timezone=True)),
    )


def downgrade():
    op.drop_table("live_dictations")
    op.drop_column("sample_corrections", "raw_input")
    op.drop_column("sample_corrections", "source_audio")
