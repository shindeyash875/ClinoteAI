"""Preserve draft versions during report review."""

import sqlalchemy as sa
from alembic import op

revision = "0011_report_edits"
down_revision = "0010_report_grants"


def upgrade():
    with op.batch_alter_table("sample_reports") as table:
        table.add_column(sa.Column("version", sa.Integer(), nullable=False, server_default="1"))
        table.add_column(sa.Column("superseded_at", sa.DateTime(timezone=True)))
        table.drop_constraint("uq_sample_reports_artifact", type_="unique")
        table.create_unique_constraint("uq_sample_report_version", ["case_id", "source_revision", "locale", "artifact_type", "version"])


def downgrade():
    op.execute("DELETE FROM sample_reports WHERE superseded_at IS NOT NULL")
    with op.batch_alter_table("sample_reports") as table:
        table.drop_constraint("uq_sample_report_version", type_="unique")
        table.create_unique_constraint("uq_sample_reports_artifact", ["case_id", "source_revision", "locale", "artifact_type"])
        table.drop_column("superseded_at")
        table.drop_column("version")
