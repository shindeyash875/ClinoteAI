import os
from datetime import datetime
from uuid import UUID

from sqlalchemy import JSON, CheckConstraint, DateTime, ForeignKey, Index, LargeBinary, String, UniqueConstraint, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

engine = create_engine(os.environ["DATABASE_URL"], pool_pre_ping=True)


class Base(DeclarativeBase):
    pass


class EvaluatorSession(Base):
    __tablename__ = "sessions"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    acknowledged_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    live_access_hash: Mapped[str | None] = mapped_column(String(64))


class Case(Base):
    __tablename__ = "cases"
    __table_args__ = (
        CheckConstraint("mode IN ('demo', 'live')", name="ck_cases_mode"),
        CheckConstraint("state IN ('new', 'processing', 'review', 'approved')", name="ck_cases_state"),
        Index("ix_cases_owner_order", "session_id", "updated_at", "id"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    session_id: Mapped[UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(120))
    mode: Mapped[str] = mapped_column(String(8))
    state: Mapped[str] = mapped_column(String(16))
    capture_context: Mapped[str] = mapped_column(String(16), default="postoperative")
    current_revision_no: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Operation(Base):
    __tablename__ = "operations"

    session_id: Mapped[UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), primary_key=True)
    route: Mapped[str] = mapped_column(String(40), primary_key=True)
    key: Mapped[str] = mapped_column(String(128), primary_key=True)
    input_hash: Mapped[str] = mapped_column(String(64))
    resource_id: Mapped[UUID]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class SampleDictation(Base):
    __tablename__ = "sample_dictations"

    case_id: Mapped[UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), primary_key=True)
    fixture_id: Mapped[str] = mapped_column(String(40))
    recording_id: Mapped[UUID] = mapped_column(unique=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class SampleCorrection(Base):
    __tablename__ = "sample_corrections"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    case_id: Mapped[UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    request_key: Mapped[str] = mapped_column(String(128))
    base_revision: Mapped[int]
    method: Mapped[str] = mapped_column(String(8))
    proposed: Mapped[str] = mapped_column(String(8))
    replacement: Mapped[str | None] = mapped_column(String(8))
    reason: Mapped[str | None] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(12))
    source_audio: Mapped[bytes | None] = mapped_column(LargeBinary)
    raw_input: Mapped[str | None] = mapped_column(String(12000))


class SampleReport(Base):
    __tablename__ = "sample_reports"
    __table_args__ = (UniqueConstraint("case_id", "source_revision", "locale", "artifact_type", "version", name="uq_sample_report_version"),)

    id: Mapped[UUID] = mapped_column(primary_key=True)
    case_id: Mapped[UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"))
    source_revision: Mapped[int]
    locale: Mapped[str] = mapped_column(String(5))
    artifact_type: Mapped[str] = mapped_column(String(16), default="operative")
    origin: Mapped[str] = mapped_column(String(12), default="template")
    version: Mapped[int] = mapped_column(default=1)
    superseded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sections: Mapped[list[dict]] = mapped_column(JSON)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deidentified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class LiveDictation(Base):
    __tablename__ = "live_dictations"

    case_id: Mapped[UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), primary_key=True)
    recording_id: Mapped[UUID] = mapped_column(unique=True)
    audio: Mapped[bytes] = mapped_column(LargeBinary)
    snapshot: Mapped[dict] = mapped_column(JSON)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CaseEdit(Base):
    __tablename__ = "case_edits"
    __table_args__ = (UniqueConstraint("case_id", "revision", name="uq_case_edit_revision"),)

    id: Mapped[UUID] = mapped_column(primary_key=True)
    case_id: Mapped[UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"))
    revision: Mapped[int]
    field_key: Mapped[str | None] = mapped_column(String(32))
    value: Mapped[str | bool | None] = mapped_column(JSON)
    reason: Mapped[str] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class RevisionApproval(Base):
    __tablename__ = "revision_approvals"

    case_id: Mapped[UUID] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), primary_key=True)
    revision: Mapped[int] = mapped_column(primary_key=True)
    approved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class ReportGrant(Base):
    __tablename__ = "report_grants"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    report_id: Mapped[UUID] = mapped_column(ForeignKey("sample_reports.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
