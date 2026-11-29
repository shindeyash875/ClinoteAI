"""Preserve approved revisions when a case is amended."""

import sqlalchemy as sa
from alembic import op

revision = "0009_case_revisions"
down_revision = "0008_report_providers"


def upgrade():
    op.create_table(
        "case_edits",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("case_id", sa.Uuid(), sa.ForeignKey("cases.id", ondelete="CASCADE"), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("field_key", sa.String(32)),
        sa.Column("value", sa.JSON()),
        sa.Column("reason", sa.String(300), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("case_id", "revision", name="uq_case_edit_revision"),
    )
    op.create_table(
        "revision_approvals",
        sa.Column("case_id", sa.Uuid(), sa.ForeignKey("cases.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("revision", sa.Integer(), primary_key=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=False),
    )
    for table in ("sample_dictations", "live_dictations"):
        op.execute(
            f"INSERT INTO revision_approvals (case_id, revision, approved_at) "
            f"SELECT cases.id, cases.current_revision_no, {table}.approved_at FROM cases "
            f"JOIN {table} ON {table}.case_id = cases.id "
            f"WHERE cases.state = 'approved' AND {table}.approved_at IS NOT NULL"
        )


def downgrade():
    op.drop_table("revision_approvals")
    op.drop_table("case_edits")
