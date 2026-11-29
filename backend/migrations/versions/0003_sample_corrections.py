"""Store sample correction proposals and approval."""

import sqlalchemy as sa
from alembic import op

revision = "0003_sample_corrections"
down_revision = "0002_sample_evidence"


def upgrade():
    op.add_column("sample_dictations", sa.Column("approved_at", sa.DateTime(timezone=True)))
    op.create_table(
        "sample_corrections",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("case_id", sa.Uuid(), sa.ForeignKey("cases.id", ondelete="CASCADE"), nullable=False),
        sa.Column("request_key", sa.String(128), nullable=False),
        sa.Column("base_revision", sa.Integer(), nullable=False),
        sa.Column("method", sa.String(8), nullable=False),
        sa.Column("proposed", sa.String(8), nullable=False),
        sa.Column("replacement", sa.String(8)),
        sa.Column("reason", sa.String(300)),
        sa.Column("status", sa.String(12), nullable=False),
    )
    op.create_index("ix_sample_corrections_case_id", "sample_corrections", ["case_id"])


def downgrade():
    op.drop_table("sample_corrections")
    op.drop_column("sample_dictations", "approved_at")
