"""Record the selected fictional capture context."""

import sqlalchemy as sa
from alembic import op

revision = "0012_capture_context"
down_revision = "0011_report_edits"


def upgrade():
    op.add_column("cases", sa.Column("capture_context", sa.String(16), server_default="postoperative", nullable=False))


def downgrade():
    op.drop_column("cases", "capture_context")
