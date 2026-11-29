"""Store separate, source-bound operative reports."""

import sqlalchemy as sa
from alembic import op

revision = "0004_sample_reports"
down_revision = "0003_sample_corrections"


def upgrade():
    op.create_table(
        "sample_reports",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("case_id", sa.Uuid(), sa.ForeignKey("cases.id", ondelete="CASCADE"), nullable=False),
        sa.Column("source_revision", sa.Integer(), nullable=False),
        sa.Column("locale", sa.String(5), nullable=False),
        sa.Column("sections", sa.JSON(), nullable=False),
        sa.Column("reviewed_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("case_id", "source_revision", "locale", name="uq_sample_reports_source"),
    )


def downgrade():
    op.drop_table("sample_reports")
