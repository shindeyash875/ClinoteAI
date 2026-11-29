"""Keep live report origin separate from fixture output."""

import sqlalchemy as sa
from alembic import op

revision = "0008_report_providers"
down_revision = "0007_learning_review"


def upgrade():
    op.add_column("sample_reports", sa.Column("origin", sa.String(12), nullable=False, server_default="template"))
    op.execute("UPDATE sample_reports SET origin = 'fixture' WHERE locale = 'hi-IN' OR artifact_type = 'learning'")


def downgrade():
    op.drop_column("sample_reports", "origin")
