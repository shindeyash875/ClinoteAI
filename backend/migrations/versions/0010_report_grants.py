"""Add expiring permissions for one released report each."""

import sqlalchemy as sa
from alembic import op

revision = "0010_report_grants"
down_revision = "0009_case_revisions"


def upgrade():
    op.create_table(
        "report_grants",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("report_id", sa.Uuid(), sa.ForeignKey("sample_reports.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_report_grants_report_id", "report_grants", ["report_id"])


def downgrade():
    op.drop_table("report_grants")
