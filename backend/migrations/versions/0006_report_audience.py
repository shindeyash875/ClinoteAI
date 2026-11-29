"""Distinguish operative reports and family explanations."""

import sqlalchemy as sa
from alembic import op

revision = "0006_report_audience"
down_revision = "0005_live_dictations"


def upgrade():
    with op.batch_alter_table("sample_reports") as table:
        table.add_column(sa.Column("artifact_type", sa.String(16), nullable=False, server_default="operative"))
        table.drop_constraint("uq_sample_reports_source", type_="unique")
        table.create_unique_constraint("uq_sample_reports_artifact", ["case_id", "source_revision", "locale", "artifact_type"])


def downgrade():
    # Family rows cannot fit the legacy uniqueness constraint.
    op.execute("DELETE FROM sample_reports WHERE artifact_type <> 'operative'")
    with op.batch_alter_table("sample_reports") as table:
        table.drop_constraint("uq_sample_reports_artifact", type_="unique")
        table.create_unique_constraint("uq_sample_reports_source", ["case_id", "source_revision", "locale"])
        table.drop_column("artifact_type")
