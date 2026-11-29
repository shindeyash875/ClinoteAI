"""Bind hosted paid-provider access to an evaluator session."""

import sqlalchemy as sa
from alembic import op

revision = "0013_hosted_access"
down_revision = "0012_capture_context"


def upgrade():
    op.add_column("sessions", sa.Column("live_access_hash", sa.String(64)))


def downgrade():
    op.drop_column("sessions", "live_access_hash")
