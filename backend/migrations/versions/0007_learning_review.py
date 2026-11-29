"""Record the separate identifier review on educational artifacts."""

import sqlalchemy as sa
from alembic import op

revision = "0007_learning_review"
down_revision = "0006_report_audience"


def upgrade():
    with op.batch_alter_table("sample_reports") as table:
        table.add_column(sa.Column("deidentified_at", sa.DateTime(timezone=True)))


def downgrade():
    with op.batch_alter_table("sample_reports") as table:
        table.drop_column("deidentified_at")
