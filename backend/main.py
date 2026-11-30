import asyncio
import hashlib
import hmac
import logging
import os
import re
import secrets
from copy import deepcopy
from contextlib import asynccontextmanager, suppress
from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID, uuid4

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, delete, func, or_, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from evidence import AUDIO, FIXTURE_ID, fixture_review
from memory import answer_question, timeline
from models import Case, CaseEdit, EvaluatorSession, LiveDictation, Operation, ReportGrant, RevisionApproval, SampleCorrection, SampleDictation, SampleReport, engine
from providers import MAX_BYTES, MAX_SECONDS, ProviderError, build_draft, configured, hindi_report, synthesize, transcribe, validate_evidence, wav_length
from reports import LABELS, learning_from_structure, printable_report, sections_for

def purge_expired_sessions() -> None:
    with Session(engine) as db:
        db.execute(delete(EvaluatorSession).where(EvaluatorSession.expires_at <= datetime.now(UTC)))
        db.commit()


async def cleanup_loop() -> None:
    while True:
        try:
            await run_in_threadpool(purge_expired_sessions)
        except SQLAlchemyError:
            logging.getLogger(__name__).warning("Session cleanup could not reach the database.")
        await asyncio.sleep(3600)


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(cleanup_loop())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


app = FastAPI(title="CliNote AI", lifespan=lifespan)
ORIGIN = os.environ.get("APP_ORIGIN", "http://localhost:8080")
COOKIE = "clinote_session"
LIFETIME = timedelta(hours=24)
PREFIX = "/api/v1"


def fail(status: int, code: str, message: str) -> HTTPException:
    return HTTPException(status, detail={"code": code, "message": message})


@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
    detail = exc.detail if isinstance(exc.detail, dict) else {"code": "HTTP_ERROR", "message": str(exc.detail)}
    return JSONResponse(
        {"error": {**detail, "requestId": request.state.request_id, "retryable": exc.status_code == 503}},
        status_code=exc.status_code,
    )


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    return await http_error(request, fail(422, "INVALID_INPUT", "Check the submitted fields."))


@app.middleware("http")
async def protect_response(request: Request, call_next):
    request.state.request_id = str(uuid4())
    response = await call_next(request)
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Request-ID"] = request.state.request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    return response


def db_session():
    with Session(engine) as db:
        yield db


def same_origin(request: Request) -> None:
    if request.headers.get("origin") != ORIGIN:
        raise fail(403, "ORIGIN_MISMATCH", "Open CliNote AI from its configured address.")


def live_available() -> bool:
    local = bool(re.fullmatch(r"http://(?:localhost|127\.0\.0\.1)(?::\d+)?", ORIGIN))
    return configured() and (local or hosted_limit() is not None)


def hosted_limit() -> int | None:
    if os.getenv("CLINOTE_HOSTED_LIVE") != "1" or not re.fullmatch(r"https://[A-Za-z0-9.-]+(?::\d+)?", ORIGIN):
        return None
    code = os.getenv("CLINOTE_HOSTED_ACCESS_CODE", "")
    limit = os.getenv("CLINOTE_HOSTED_HOURLY_LIMIT", "")
    if len(code) < 24 or not re.fullmatch(r"[0-9]{1,3}", limit) or not 1 <= int(limit) <= 100:
        return None
    return int(limit)


def session_live_access(session: EvaluatorSession | None) -> bool:
    if hosted_limit() is None:
        return True
    return bool(session and session.live_access_hash and hmac.compare_digest(
        session.live_access_hash, digest(os.environ["CLINOTE_HOSTED_ACCESS_CODE"]),
    ))


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def lookup_session(request: Request, db: Session) -> EvaluatorSession | None:
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    return db.scalar(
        select(EvaluatorSession).where(
            EvaluatorSession.token_hash == digest(token),
            EvaluatorSession.expires_at > datetime.now(UTC),
        )
    )


def require_session(request: Request, db: Session = Depends(db_session)) -> EvaluatorSession:
    session = lookup_session(request, db)
    if session is None:
        raise fail(401, "SESSION_REQUIRED", "Start a new private sample session.")
    return session


class Acknowledge(BaseModel):
    model_config = ConfigDict(extra="forbid")
    acknowledged: Literal[True]
    accessCode: str | None = Field(None, min_length=1, max_length=256)


class CreateCase(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: Literal["sample", "live"]
    title: str = Field(default="Fictional operative case", min_length=1, max_length=120)
    captureContext: Literal["postoperative", "intraoperative"] = "postoperative"


def utc_iso(value: datetime) -> str:
    # SQLite drops timezone information in local tests. Stored times are UTC.
    return (value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)).isoformat()


def case_response(case: Case) -> dict:
    return {
        "id": case.id,
        "title": case.title,
        "mode": case.mode,
        "state": case.state,
        "captureContext": case.capture_context,
        "currentRevision": case.current_revision_no,
        "createdAt": utc_iso(case.created_at),
        "updatedAt": utc_iso(case.updated_at),
    }


@app.get(PREFIX + "/health/live")
def liveness():
    return {"status": "ok"}


@app.get(PREFIX + "/health/ready")
def readiness(db: Session = Depends(db_session)):
    try:
        revision = db.scalar(text("SELECT version_num FROM alembic_version"))
    except SQLAlchemyError:
        raise fail(503, "DATABASE_UNAVAILABLE", "The database is still starting.") from None
    if revision != "0013_hosted_access":
        raise fail(503, "SCHEMA_UNAVAILABLE", "The database migration is incomplete.")
    return {"status": "ready"}


@app.get(PREFIX + "/capabilities")
def capabilities(request: Request, db: Session = Depends(db_session)):
    live = live_available()
    gated = live and hosted_limit() is not None
    return {
        "mode": "live" if live else "demo", "liveAvailable": live, "recordingMimeTypes": ["audio/wav"] if live else [],
        "captureLocales": ["en-IN", "hi-IN"] if live else [], "reportLocales": ["en-IN", "hi-IN"], "maxRecordingMs": MAX_SECONDS * 1000,
        "familyReportLocales": ["hi-IN", "mr-IN", "ta-IN"] if live else ["hi-IN"],
        "maxCorrectionMs": 10_000, "maxBytes": 5_242_880, "ttsAvailable": live,
        "liveAccessRequired": gated, "sessionLiveEnabled": live and (not gated or session_live_access(lookup_session(request, db))),
    }


@app.post(PREFIX + "/session", status_code=201, dependencies=[Depends(same_origin)])
def start_session(payload: Acknowledge, request: Request, response: Response, db: Session = Depends(db_session)):
    existing = lookup_session(request, db)
    access_hash = None
    if payload.accessCode is not None:
        if not live_available() or hosted_limit() is None or not hmac.compare_digest(
            digest(payload.accessCode), digest(os.environ["CLINOTE_HOSTED_ACCESS_CODE"]),
        ):
            raise fail(403, "LIVE_ACCESS_DENIED", "The live evaluation code was not accepted.")
        access_hash = digest(payload.accessCode)
    if existing:
        if access_hash:
            existing.live_access_hash = access_hash
            db.commit()
        return {"expiresAt": existing.expires_at}
    now = datetime.now(UTC)
    token = secrets.token_urlsafe(32)
    expires = now + LIFETIME
    db.add(EvaluatorSession(
        id=uuid4(), token_hash=digest(token), acknowledged_at=now, created_at=now, expires_at=expires,
        live_access_hash=access_hash,
    ))
    db.commit()
    response.set_cookie(
        COOKIE, token, max_age=int(LIFETIME.total_seconds()), httponly=True, samesite="lax",
        secure=ORIGIN.startswith("https://"),
    )
    return {"expiresAt": expires}


@app.post(PREFIX + "/cases", status_code=201, dependencies=[Depends(same_origin)])
def create_case(
    payload: CreateCase,
    key: str = Header(alias="Idempotency-Key", min_length=1, max_length=128),
    session: EvaluatorSession = Depends(require_session),
    db: Session = Depends(db_session),
):
    if payload.kind == "live" and not live_available():
        raise fail(503, "LIVE_DISABLED", "Live recording is unavailable in this milestone.")
    if payload.kind == "live" and not session_live_access(session):
        raise fail(403, "LIVE_ACCESS_DENIED", "Unlock live evaluation first.")
    if payload.kind == "sample" and payload.captureContext != "postoperative":
        raise fail(422, "SAMPLE_CONTEXT", "The built-in sample is a postoperative recording.")
    # Serialize case creation for the session so concurrent retries share one result.
    db.execute(select(EvaluatorSession.id).where(EvaluatorSession.id == session.id).with_for_update())
    operation_id = (session.id, "create_case", key)
    input_hash = digest(payload.model_dump_json())
    compatible_hash = digest(payload.model_dump_json(exclude={"captureContext"})) if payload.captureContext == "postoperative" else input_hash
    operation = db.get(Operation, operation_id)
    if operation:
        if operation.input_hash not in (input_hash, compatible_hash):
            raise fail(409, "KEY_REUSED", "Use a new request key for a changed case.")
        return case_response(owned_case(db, session.id, operation.resource_id))
    now = datetime.now(UTC)
    case = Case(id=uuid4(), session_id=session.id, title=payload.title, mode="live" if payload.kind == "live" else "demo",
                state="new", capture_context=payload.captureContext, created_at=now, updated_at=now)
    db.add(case)
    db.add(Operation(session_id=session.id, route="create_case", key=key, input_hash=input_hash, resource_id=case.id, created_at=now))
    result = case_response(case)
    db.commit()
    return result


def owned_case(db: Session, session_id: UUID, case_id: UUID) -> Case:
    case = db.scalar(select(Case).where(Case.id == case_id, Case.session_id == session_id))
    if case is None:
        raise fail(404, "CASE_NOT_FOUND", "This case is unavailable.")
    return case


@app.get(PREFIX + "/cases")
def list_cases(
    limit: int = Query(20, ge=1, le=50),
    cursor: UUID | None = None,
    session: EvaluatorSession = Depends(require_session),
    db: Session = Depends(db_session),
):
    statement = select(Case).where(Case.session_id == session.id)
    if cursor:
        anchor = owned_case(db, session.id, cursor)
        statement = statement.where(or_(
            Case.updated_at < anchor.updated_at, and_(Case.updated_at == anchor.updated_at, Case.id < anchor.id),
        ))
    rows = list(db.scalars(statement.order_by(Case.updated_at.desc(), Case.id.desc()).limit(limit + 1)))
    return {"items": [case_response(case) for case in rows[:limit]], "nextCursor": rows[limit - 1].id if len(rows) > limit else None}


@app.get(PREFIX + "/cases/{case_id}")
def get_case(case_id: UUID, session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session)):
    return case_response(owned_case(db, session.id, case_id))


@app.delete(PREFIX + "/cases/{case_id}", status_code=204, dependencies=[Depends(same_origin)])
def delete_case(case_id: UUID, session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session)):
    db.execute(delete(Case).where(Case.id == case_id, Case.session_id == session.id))
    db.commit()
    return Response(status_code=204)


class SampleInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fixtureId: Literal["laterality-v1"]


def sample_review(db: Session, case: Case, revision: int | None = None) -> dict:
    dictation = get_dictation(db, case)
    if dictation is None:
        raise fail(409, "REVIEW_UNAVAILABLE", "Start the sample dictation first.")
    current = case.current_revision_no
    selected = current if revision is None else revision
    if selected is None or current is None or selected > current:
        raise fail(404, "REVISION_UNAVAILABLE", "This revision is unavailable.")
    snapshot = deepcopy(dictation.snapshot) if isinstance(dictation, LiveDictation) else fixture_review(dictation.recording_id)
    corrections = db.scalars(select(SampleCorrection).where(
        SampleCorrection.case_id == case.id, SampleCorrection.status == "confirmed",
        SampleCorrection.base_revision < selected,
    ).order_by(SampleCorrection.base_revision)).all()
    edits = db.scalars(select(CaseEdit).where(CaseEdit.case_id == case.id, CaseEdit.revision <= selected)).all()
    history = apply_edits(snapshot, corrections, edits)
    stored_approval = db.get(RevisionApproval, (case.id, selected))
    approval = stored_approval.approved_at if stored_approval else None
    approved_revisions = list(db.scalars(select(RevisionApproval.revision).where(
        RevisionApproval.case_id == case.id,
    ).order_by(RevisionApproval.revision.desc())))
    return {"case": case_response(case), "revision": selected, "status": "approved" if approval else "draft",
            "origin": "live" if case.mode == "live" else "fixture", "approvedAt": utc_iso(approval) if approval else None,
            "recordingId": dictation.recording_id, "correctionHistory": history,
            "approvedRevisions": approved_revisions, **snapshot}


def get_dictation(db: Session, case: Case) -> LiveDictation | SampleDictation | None:
    return db.get(LiveDictation if case.mode == "live" else SampleDictation, case.id)


def apply_edits(snapshot: dict, corrections: list[SampleCorrection], edits: list[CaseEdit]) -> list[dict]:
    changes = [(change.base_revision + 1, "laterality", change.replacement, change.reason, change.method, change.id)
               for change in corrections]
    changes.extend((edit.revision, edit.field_key, edit.value, edit.reason, "keyboard", edit.id) for edit in edits)
    fields = {field["key"]: field for field in snapshot["fields"]}
    touched = set()
    history = []
    for revision, key, value, reason, method, change_id in sorted(changes, key=lambda item: item[0]):
        field = fields.get(key)
        history.append({"id": change_id, "revision": revision, "fieldKey": key, "before": field["value"] if field else None,
                        "after": value, "reason": reason, "method": method})
        if field is None:
            continue
        field.update(value=value, sourceKind="clinician" if value is not None else "unknown", correctionId=change_id)
        touched.add(key)
        if key == "laterality" and value in ("left", "right") and fields["side_specific"]["value"] is None:
            fields["side_specific"].update(value=True, sourceKind="clinician", correctionId=change_id)
            touched.add("side_specific")
    flags = [flag for flag in snapshot["flags"] if flag["code"] != "MISSING_REQUIRED" and flag["fieldKey"] not in touched]
    required = {"procedure"}
    if fields["side_specific"]["value"] is True:
        required.add("laterality")
    for key in ("procedure", "findings", "complications", "side_specific", "laterality"):
        if key == "laterality" and key not in required:
            continue
        if fields[key]["value"] is None and not any(flag["fieldKey"] == key for flag in flags):
            code, severity = ("MISSING_REQUIRED", "blocking") if key in required else ("UNDOCUMENTED", "warning")
            flags.append({"code": code, "fieldKey": key, "severity": severity, "segmentIds": []})
    if fields["side_specific"]["value"] is False and fields["laterality"]["value"] is not None:
        flags.append({"code": "CONFLICTING_SIDE_SCOPE", "fieldKey": "laterality", "severity": "blocking", "segmentIds": []})
    snapshot["flags"] = flags
    return history


@app.post(PREFIX + "/cases/{case_id}/dictation", dependencies=[Depends(same_origin)])
def load_dictation(
    case_id: UUID,
    payload: SampleInput,
    _key: str = Header(alias="Idempotency-Key", min_length=1, max_length=128),
    session: EvaluatorSession = Depends(require_session),
    db: Session = Depends(db_session),
):
    case = db.scalar(select(Case).where(Case.id == case_id, Case.session_id == session.id).with_for_update())
    if case is None:
        raise fail(404, "CASE_NOT_FOUND", "This case is unavailable.")
    if case.mode != "demo":
        raise fail(409, "SAMPLE_ONLY", "This case expects a live recording.")
    if db.get(SampleDictation, case.id) is None:
        db.add(SampleDictation(case_id=case.id, fixture_id=payload.fixtureId, recording_id=uuid4()))
        case.state = "review"
        case.current_revision_no = 1
        case.updated_at = datetime.now(UTC)
        db.flush()
    result = sample_review(db, case)
    db.commit()
    return result


@app.get(PREFIX + "/cases/{case_id}/review")
def get_review(
    case_id: UUID, revision: int | None = Query(None, ge=1),
    session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session),
):
    return sample_review(db, owned_case(db, session.id, case_id), revision)


@app.get(PREFIX + "/cases/{case_id}/audio/{recording_id}")
def get_audio(
    case_id: UUID, recording_id: UUID, request: Request,
    session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session),
):
    case = owned_case(db, session.id, case_id)
    dictation = get_dictation(db, case)
    if dictation is None or dictation.recording_id != recording_id:
        raise fail(404, "RECORDING_NOT_FOUND", "This recording is unavailable.")
    if isinstance(dictation, LiveDictation):
        return live_audio_response(dictation.audio, request.headers.get("range"))
    return FileResponse(AUDIO, media_type="audio/wav")


def live_audio_response(audio: bytes, requested_range: str | None) -> Response:
    size = len(audio)
    headers = {"Accept-Ranges": "bytes"}
    if requested_range is None:
        return Response(audio, media_type="audio/wav", headers=headers)
    match = re.fullmatch(r"bytes=(\d{0,12})-(\d{0,12})", requested_range)
    if match and any(match.groups()):
        left, right = match.groups()
        start = int(left) if left else max(0, size - int(right))
        end = min(size - 1, int(right)) if left and right else size - 1
        if start <= end and start < size:
            headers["Content-Range"] = f"bytes {start}-{end}/{size}"
            return Response(audio[start:end + 1], status_code=206, media_type="audio/wav", headers=headers)
    headers["Content-Range"] = f"bytes */{size}"
    return Response(status_code=416, headers=headers)


async def read_wav(request: Request) -> bytes:
    if not live_available():
        raise fail(503, "LIVE_DISABLED", "Enable local live mode with server-side keys.")
    if request.headers.get("content-type") != "audio/wav":
        raise fail(415, "UNSUPPORTED_AUDIO", "Send a mono PCM WAV file.")
    audio = bytearray()
    async for part in request.stream():
        if len(audio) + len(part) > MAX_BYTES:
            raise fail(413, "AUDIO_TOO_LARGE", "The recording exceeds 5 MiB.")
        audio.extend(part)
    return bytes(audio)


def check_provider_budget(db: Session, owner: UUID, now: datetime) -> None:
    global_limit = hosted_limit()
    if global_limit is not None:
        if not session_live_access(db.get(EvaluatorSession, owner)):
            raise fail(403, "LIVE_ACCESS_DENIED", "Unlock live evaluation first.")
        if db.get_bind().dialect.name != "postgresql":
            raise fail(503, "HOSTED_DATABASE_REQUIRED", "Hosted evaluation requires PostgreSQL.")
        # Serialize the global budget reservation across API workers.
        db.execute(text("SELECT pg_advisory_xact_lock(187531264)"))
    paid_routes = ("live_dictation", "live_correction", "question_transcript", "report_speech", "hindi_report", "retry_draft")
    attempts = db.scalar(select(func.count()).select_from(Operation).where(
        Operation.session_id == owner, Operation.route.in_(paid_routes),
        Operation.created_at > now - timedelta(hours=1),
    ))
    if attempts >= 5:
        raise fail(429, "LIVE_LIMIT", "This session has reached its five provider requests for the hour.")
    if global_limit is not None:
        total = db.scalar(select(func.count()).select_from(Operation).where(
            Operation.route.in_(paid_routes), Operation.created_at > now - timedelta(hours=1),
        ))
        if total >= global_limit:
            raise fail(429, "HOSTED_LIMIT", "Live evaluation has reached its hourly quota. The keyless sample remains available.")


def reserve_provider_request(db: Session, owner: UUID, route: str, key: str, input_hash: str) -> None:
    existing = db.get(Operation, (owner, route, key))
    if existing:
        if existing.input_hash != input_hash:
            raise fail(409, "KEY_REUSED", "Use a new request key for a changed request.")
        raise fail(409, "REQUEST_ALREADY_USED", "This provider request was already submitted. Retry with a new request.")
    now = datetime.now(UTC)
    check_provider_budget(db, owner, now)
    db.add(Operation(session_id=owner, route=route, key=key, input_hash=input_hash, resource_id=uuid4(), created_at=now))
    db.commit()


@app.post(PREFIX + "/cases/{case_id}/live-dictation", dependencies=[Depends(same_origin)])
def process_live(
    case_id: UUID, audio: bytes = Depends(read_wav),
    key: str = Header(alias="Idempotency-Key", min_length=1, max_length=128),
    session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session),
):
    owner_id = session.id
    db.execute(select(EvaluatorSession.id).where(EvaluatorSession.id == owner_id).with_for_update())
    case = lock_case(db, owner_id, case_id)
    if case.mode != "live":
        raise fail(409, "LIVE_CASE_REQUIRED", "Start a live case to submit a recording.")
    route = "live_dictation"
    input_hash = hashlib.sha256(case_id.bytes + audio).hexdigest()
    existing = db.get(Operation, (owner_id, route, key))
    if existing:
        if existing.input_hash != input_hash:
            raise fail(409, "KEY_REUSED", "Use a new request key for a changed recording.")
        if get_dictation(db, case) is not None:
            return sample_review(db, case)
        raise fail(409, "RECORDING_RETRY", "If processing is no longer running, submit again with a new request.")
    now = datetime.now(UTC)
    if case.state == "processing" and utc_iso(case.updated_at) < utc_iso(now - timedelta(seconds=100)):
        case.state = "new"
    if case.state != "new":
        raise fail(409, "RECORDING_ALREADY_SUBMITTED", "Wait for processing or start a new live case.")
    check_provider_budget(db, owner_id, now)
    try:
        duration = wav_length(audio)
    except ProviderError as error:
        raise fail(error.status, error.code, str(error)) from None
    recording_id = uuid4()
    db.add(Operation(session_id=owner_id, route=route, key=key, input_hash=input_hash, resource_id=recording_id, created_at=now))
    case.state, case.updated_at = "processing", now
    db.commit()
    try:
        segments = transcribe(audio, duration)
    except ProviderError as error:
        if error.status not in (429, 502, 503, 504):
            case = lock_case(db, owner_id, case_id)
            if case.state == "processing" and utc_iso(case.updated_at) == utc_iso(now):
                case.state, case.updated_at = "new", datetime.now(UTC)
                db.commit()
            raise fail(error.status, error.code, f"Sarvam could not transcribe the clip. {error}") from None
        snapshot = validate_evidence([], [])
        snapshot["draftNotice"] = "Sarvam did not finish transcription. Your recording was saved. Retry processing to continue with this recording."
    else:
        try:
            snapshot = build_draft(segments)
        except ProviderError:
            snapshot = validate_evidence(segments, [])
            snapshot["draftNotice"] = "Gemini did not finish the draft. Your recording and transcript were saved. Retry drafting or fill the missing fields yourself."
    case = lock_case(db, owner_id, case_id)
    if case.state != "processing" or utc_iso(case.updated_at) != utc_iso(now):
        raise fail(409, "STALE_RECORDING", "The case changed while the recording was processing.")
    db.add(LiveDictation(case_id=case.id, recording_id=recording_id, audio=audio, snapshot=snapshot))
    case.state, case.current_revision_no, case.updated_at = "review", 1, datetime.now(UTC)
    db.flush()
    review = sample_review(db, case)
    db.commit()
    return review


@app.post(PREFIX + "/cases/{case_id}/retry-draft", dependencies=[Depends(same_origin)])
def retry_live_draft(
    case_id: UUID, key: str = Header(alias="Idempotency-Key", min_length=1, max_length=128),
    session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session),
):
    if not live_available():
        raise fail(503, "LIVE_DISABLED", "Enable local live mode to retry drafting.")
    owner = session.id
    db.execute(select(EvaluatorSession.id).where(EvaluatorSession.id == owner).with_for_update())
    case = lock_case(db, owner, case_id)
    dictation = get_dictation(db, case)
    if not isinstance(dictation, LiveDictation) or not dictation.snapshot.get("draftNotice"):
        raise fail(409, "RETRY_UNAVAILABLE", "This case has no incomplete provider draft.")
    require_current_draft(case, 1)
    segments = deepcopy(dictation.snapshot["segments"])
    audio = dictation.audio if not segments else None
    reserve_provider_request(db, owner, "retry_draft", key, digest(str(case_id)))
    if audio is not None:
        try:
            segments = transcribe(audio, wav_length(audio))
        except ProviderError as error:
            raise fail(error.status, error.code, f"Sarvam did not finish. Your recording is still saved. {error}") from None
    try:
        snapshot = build_draft(segments)
    except ProviderError as error:
        if audio is None:
            raise fail(error.status, error.code, f"Gemini did not finish. The recording and transcript are still saved. {error}") from None
        snapshot = validate_evidence(segments, [])
        snapshot["draftNotice"] = "Gemini did not finish the draft. Your recording and transcript were saved. Retry drafting or fill the missing fields yourself."
    case = lock_case(db, owner, case_id)
    require_current_draft(case, 1)
    dictation = get_dictation(db, case)
    if dictation.snapshot.get("draftNotice"):
        dictation.snapshot = snapshot
        case.updated_at = datetime.now(UTC)
        db.flush()
    result = sample_review(db, case)
    db.commit()
    return result


class CorrectionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=1)
    fieldKey: Literal["laterality"]
    fixtureId: Literal["laterality-correction-v1"] | None = None
    text: Literal["left", "right"] | None = None


class Confirmation(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    revision: int = Field(ge=1)
    replacement: Literal["left", "right"]
    reason: str = Field(min_length=1, max_length=300)


class Approval(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=1)
    attested: Literal[True]


class CaseApproval(Approval):
    acknowledgeUndocumented: Literal[True] | None = None


def lock_case(db: Session, owner: UUID, case_id: UUID) -> Case:
    case = db.scalar(select(Case).where(Case.id == case_id, Case.session_id == owner).with_for_update())
    if case is None:
        raise fail(404, "CASE_NOT_FOUND", "This case is unavailable.")
    return case


def require_current_draft(case: Case, revision: int) -> None:
    if case.state != "review" or case.current_revision_no != revision:
        raise fail(409, "STALE_OR_LOCKED", "Reload the current draft before editing.")


def proposal_response(proposal: SampleCorrection) -> dict:
    voice = proposal.method == "voice"
    origin = "live" if proposal.raw_input is not None else "fixture" if voice else "keyboard"
    return {"id": proposal.id, "revision": proposal.base_revision, "fieldKey": "laterality",
            "method": proposal.method, "origin": origin,
            "rawInput": proposal.raw_input or ("Correction: the right side." if voice else proposal.proposed),
            "replacement": proposal.proposed, "status": proposal.status}


@app.post(PREFIX + "/cases/{case_id}/corrections", status_code=201, dependencies=[Depends(same_origin)])
def propose_correction(
    case_id: UUID, payload: CorrectionInput,
    key: str = Header(alias="Idempotency-Key", min_length=1, max_length=128),
    session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session),
):
    case = lock_case(db, session.id, case_id)
    if case.mode == "live" and payload.fixtureId:
        raise fail(409, "FIXTURE_NOT_ALLOWED", "Enter a typed correction for this live case.")
    if bool(payload.fixtureId) == bool(payload.text):
        raise fail(422, "INVALID_CORRECTION", "Choose the sample clip or enter a side.")
    method = "voice" if payload.fixtureId else "keyboard"
    proposed = "right" if payload.fixtureId else payload.text
    existing = db.scalar(select(SampleCorrection).where(
        SampleCorrection.case_id == case.id, SampleCorrection.request_key == key,
    ))
    if existing:
        if (existing.base_revision, existing.method, existing.proposed) != (payload.revision, method, proposed):
            raise fail(409, "KEY_REUSED", "This request key already identifies a different correction.")
        return proposal_response(existing)
    require_current_draft(case, payload.revision)
    proposal = SampleCorrection(id=uuid4(), case_id=case.id, request_key=key, base_revision=payload.revision,
                                method=method, proposed=proposed, status="proposed")
    db.add(proposal)
    result = proposal_response(proposal)
    db.commit()
    return result


def find_proposal(db: Session, case_id: UUID, proposal_id: UUID) -> SampleCorrection:
    proposal = db.get(SampleCorrection, proposal_id)
    if proposal is None or proposal.case_id != case_id:
        raise fail(404, "CORRECTION_NOT_FOUND", "This correction is unavailable.")
    return proposal


@app.post(PREFIX + "/cases/{case_id}/live-correction", status_code=201, dependencies=[Depends(same_origin)])
def live_correction(
    case_id: UUID, revision: int = Query(ge=1), audio: bytes = Depends(read_wav),
    key: str = Header(alias="Idempotency-Key", min_length=1, max_length=128),
    session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session),
):
    owner = session.id
    db.execute(select(EvaluatorSession.id).where(EvaluatorSession.id == owner).with_for_update())
    case = lock_case(db, owner, case_id)
    if case.mode != "live":
        raise fail(409, "LIVE_CASE_REQUIRED", "Use a live draft to submit a recorded correction.")
    route = "live_correction"
    input_hash = hashlib.sha256(case_id.bytes + str(revision).encode() + b":" + audio).hexdigest()
    existing = db.get(Operation, (owner, route, key))
    if existing:
        if existing.input_hash != input_hash:
            raise fail(409, "KEY_REUSED", "Use a new request key for a changed correction.")
        proposal = db.get(SampleCorrection, existing.resource_id)
        if proposal:
            return proposal_response(proposal)
        raise fail(409, "RECORDING_RETRY", "If processing is no longer running, submit again with a new request.")
    require_current_draft(case, revision)
    now = datetime.now(UTC)
    check_provider_budget(db, owner, now)
    try:
        duration = wav_length(audio)
    except ProviderError as error:
        raise fail(error.status, error.code, str(error)) from None
    if duration > 10_000:
        raise fail(422, "CORRECTION_TOO_LONG", "Record a correction up to 10 seconds long.")
    proposal_id = uuid4()
    db.add(Operation(session_id=owner, route=route, key=key, input_hash=input_hash, resource_id=proposal_id, created_at=now))
    db.commit()
    try:
        recognized = " ".join(segment["text"] for segment in transcribe(audio, duration))
    except ProviderError as error:
        raise fail(error.status, error.code, str(error)) from None
    side_words = set(re.findall(r"(?i)\b(?:left|right)\b|बायाँ|बाएं|दायाँ|दाएं", recognized.casefold()))
    sides = {"left" if word in ("left", "बायाँ", "बाएं") else "right" for word in side_words}
    if len(sides) != 1 or re.search(r"(?i)\b(?:not|never|no)\b|नहीं", recognized):
        raise fail(422, "AMBIGUOUS_CORRECTION", "Say one side clearly, or use the typed correction.")
    case = lock_case(db, owner, case_id)
    require_current_draft(case, revision)
    proposal = SampleCorrection(id=proposal_id, case_id=case.id, request_key=key, base_revision=revision,
                                method="voice", proposed=sides.pop(), status="proposed",
                                source_audio=audio, raw_input=recognized)
    db.add(proposal)
    result = proposal_response(proposal)
    db.commit()
    return result


@app.get(PREFIX + "/cases/{case_id}/corrections/{proposal_id}/audio")
def correction_audio(case_id: UUID, proposal_id: UUID, request: Request, session: EvaluatorSession = Depends(require_session),
                     db: Session = Depends(db_session)):
    owned_case(db, session.id, case_id)
    proposal = find_proposal(db, case_id, proposal_id)
    if proposal.method != "voice":
        raise fail(404, "RECORDING_NOT_FOUND", "This correction has no audio.")
    if proposal.source_audio is not None:
        return live_audio_response(proposal.source_audio, request.headers.get("range"))
    return FileResponse(AUDIO.with_name("laterality-correction-v1.wav"), media_type="audio/wav")


@app.post(PREFIX + "/cases/{case_id}/corrections/{proposal_id}/confirm", dependencies=[Depends(same_origin)])
def confirm_correction(case_id: UUID, proposal_id: UUID, payload: Confirmation,
                       session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session)):
    case = lock_case(db, session.id, case_id)
    proposal = find_proposal(db, case.id, proposal_id)
    if proposal.status == "confirmed" and (proposal.base_revision, proposal.replacement, proposal.reason) == (
        payload.revision, payload.replacement, payload.reason,
    ):
        return sample_review(db, case, proposal.base_revision + 1)
    require_current_draft(case, payload.revision)
    if proposal.status != "proposed" or proposal.base_revision != payload.revision:
        raise fail(409, "STALE_CORRECTION", "Create a new proposal for this revision.")
    proposal.status, proposal.replacement, proposal.reason = "confirmed", payload.replacement, payload.reason
    case.current_revision_no = payload.revision + 1
    case.updated_at = datetime.now(UTC)
    db.flush()
    result = sample_review(db, case)
    db.commit()
    return result


@app.post(PREFIX + "/cases/{case_id}/corrections/{proposal_id}/cancel", dependencies=[Depends(same_origin)])
def cancel_correction(case_id: UUID, proposal_id: UUID, session: EvaluatorSession = Depends(require_session),
                      db: Session = Depends(db_session)):
    case = lock_case(db, session.id, case_id)
    proposal = find_proposal(db, case.id, proposal_id)
    if proposal.status == "confirmed":
        raise fail(409, "CORRECTION_CONFIRMED", "A confirmed correction is part of the case history.")
    proposal.status = "cancelled"
    result = proposal_response(proposal)
    db.commit()
    return result


@app.post(PREFIX + "/cases/{case_id}/approve", dependencies=[Depends(same_origin)])
def approve_case(case_id: UUID, payload: CaseApproval, session: EvaluatorSession = Depends(require_session),
                 db: Session = Depends(db_session)):
    case = lock_case(db, session.id, case_id)
    if case.state == "approved" and case.current_revision_no == payload.revision:
        return sample_review(db, case)
    require_current_draft(case, payload.revision)
    flags = sample_review(db, case)["flags"]
    if any(flag["severity"] == "blocking" for flag in flags):
        raise fail(409, "UNRESOLVED_FLAGS", "Resolve the blocking documentation flags before approval.")
    if flags and not payload.acknowledgeUndocumented:
        raise fail(409, "UNDOCUMENTED_REVIEW_REQUIRED", "Confirm that the undocumented fields should remain undocumented.")
    now = datetime.now(UTC)
    get_dictation(db, case).approved_at = now
    case.state, case.updated_at = "approved", now
    db.add(RevisionApproval(case_id=case.id, revision=payload.revision, approved_at=now))
    db.flush()
    result = sample_review(db, case)
    ensure_report(db, case, result, "en-IN")
    db.commit()
    return result


class FieldEdit(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    revision: int = Field(ge=1)
    fieldKey: str = Field(min_length=1, max_length=32)
    value: str | bool | None
    reason: str = Field(min_length=1, max_length=300)


class Amendment(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    revision: int = Field(ge=1)
    reason: str = Field(min_length=1, max_length=300)


def append_case_edit(db: Session, case: Case, revision: int, field_key: str | None, value, reason: str) -> dict:
    now = datetime.now(UTC)
    case.current_revision_no, case.state, case.updated_at = revision + 1, "review", now
    db.add(CaseEdit(id=uuid4(), case_id=case.id, revision=revision + 1, field_key=field_key,
                    value=value, reason=reason, created_at=now))
    db.flush()
    result = sample_review(db, case)
    db.commit()
    return result


@app.post(PREFIX + "/cases/{case_id}/fields", dependencies=[Depends(same_origin)])
def edit_field(case_id: UUID, payload: FieldEdit, session: EvaluatorSession = Depends(require_session),
               db: Session = Depends(db_session)):
    case = lock_case(db, session.id, case_id)
    require_current_draft(case, payload.revision)
    key, value = payload.fieldKey, payload.value
    if key not in LABELS:
        raise fail(422, "INVALID_FIELD", "Choose a supported documentation field.")
    if value is not None and (
        (key == "side_specific" and not isinstance(value, bool))
        or (key == "laterality" and value not in ("left", "right"))
        or (key not in ("laterality", "side_specific") and (not isinstance(value, str) or not 1 <= len(value.strip()) <= 1500))
    ):
        raise fail(422, "INVALID_FIELD_VALUE", "Enter a valid value for the selected field.")
    return append_case_edit(db, case, payload.revision, key, value, payload.reason)


@app.post(PREFIX + "/cases/{case_id}/amend", status_code=201, dependencies=[Depends(same_origin)])
def amend_case(case_id: UUID, payload: Amendment, session: EvaluatorSession = Depends(require_session),
               db: Session = Depends(db_session)):
    case = lock_case(db, session.id, case_id)
    approved_source(db, case, payload.revision)
    return append_case_edit(db, case, payload.revision, None, None, payload.reason)


class ReportInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=1)
    locale: Literal["hi-IN", "mr-IN", "ta-IN", "en-IN"]
    artifactType: Literal["operative", "family", "handover", "learning"] = "operative"


class ReportApproval(Approval):
    version: int = Field(ge=1)
    deidentified: Literal[True] | None = None


class ReportEdit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: int = Field(ge=1)
    values: dict[str, str]


def report_response(report: SampleReport) -> dict:
    return {"id": str(report.id), "sourceRevision": report.source_revision, "locale": report.locale,
            "artifactType": report.artifact_type,
            "version": report.version or 1, "origin": report.origin,
            "status": "superseded" if report.superseded_at else "released" if report.reviewed_at else "draft", "sections": report.sections,
            "deidentifiedAt": utc_iso(report.deidentified_at) if report.deidentified_at else None,
            "reviewedAt": utc_iso(report.reviewed_at) if report.reviewed_at else None}


def approved_source(db: Session, case: Case, revision: int) -> dict:
    if case.state != "approved" or case.current_revision_no != revision:
        raise fail(409, "SOURCE_NOT_APPROVED", "Approve the current operative note first.")
    return sample_review(db, case, revision)


def approved_snapshot(db: Session, case: Case, revision: int) -> dict:
    view = sample_review(db, case, revision)
    if view["status"] != "approved":
        raise fail(409, "SOURCE_NOT_APPROVED", "Select an approved revision.")
    return view


def ensure_report(db: Session, case: Case, review: dict, locale: str, artifact_type: str = "operative") -> SampleReport:
    if (artifact_type == "family" and locale != "hi-IN") or (artifact_type in ("handover", "learning") and locale != "en-IN"):
        raise fail(422, "ARTIFACT_LOCALE_UNAVAILABLE", "This report type is unavailable in the requested language.")
    if case.mode == "live" and locale == "hi-IN":
        raise fail(409, "LIVE_TRANSLATION_UNAVAILABLE", "The Hindi fixture is available in the fictional sample only.")
    report = db.scalar(select(SampleReport).where(
        SampleReport.case_id == case.id, SampleReport.source_revision == review["revision"],
        SampleReport.locale == locale, SampleReport.artifact_type == artifact_type, SampleReport.superseded_at.is_(None),
    ))
    if report is not None:
        return report
    sections = (learning_from_structure(review["fields"]) if artifact_type == "learning" and case.mode == "live"
                else sections_for(review["fields"], locale, artifact_type))
    if sections is None:
        if artifact_type == "learning":
            raise fail(409, "LEARNING_SAMPLE_MISMATCH", "These notes are available only for the matching fictional source.")
        raise fail(409, "FIXTURE_TRANSLATION_UNAVAILABLE", "The sample Hindi report is available only for the matching fictional note.")
    if artifact_type == "operative" and locale == "en-IN":
        sections.extend(
            {"key": f"additional_observation_{index}", "label": "Additional observation", "value": item["quote"]}
            for index, item in enumerate(review.get("additionalObservations", []), start=1)
        )
    report = SampleReport(id=uuid4(), case_id=case.id, source_revision=review["revision"], locale=locale,
                          artifact_type=artifact_type, sections=sections,
                          origin="fixture" if locale == "hi-IN" or (artifact_type == "learning" and case.mode == "demo") else "template",
                          reviewed_at=db.get(RevisionApproval, (case.id, review["revision"])).approved_at
                          if artifact_type == "operative" and locale == "en-IN" else None)
    db.add(report)
    return report


def owned_report(db: Session, case_id: UUID, report_id: UUID) -> SampleReport:
    report = db.get(SampleReport, report_id)
    if report is None or report.case_id != case_id:
        raise fail(404, "REPORT_NOT_FOUND", "This report is unavailable.")
    return report


@app.get(PREFIX + "/cases/{case_id}/reports")
def list_reports(case_id: UUID, revision: int = Query(ge=1),
                 session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session)):
    case = lock_case(db, session.id, case_id)
    review = approved_snapshot(db, case, revision)
    # Generate English for cases approved before the reports migration.
    ensure_report(db, case, review, "en-IN")
    db.flush()
    reports = db.scalars(select(SampleReport).where(
        SampleReport.case_id == case.id, SampleReport.source_revision == revision,
        SampleReport.superseded_at.is_(None),
    ).order_by(SampleReport.locale)).all()
    result = {"items": [report_response(report) for report in reports]}
    db.commit()
    return result


@app.post(PREFIX + "/cases/{case_id}/reports", status_code=201, dependencies=[Depends(same_origin)])
def create_report(case_id: UUID, payload: ReportInput,
                  key: str | None = Header(None, alias="Idempotency-Key", min_length=1, max_length=128),
                  session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session)):
    owner = session.id
    if payload.locale in ("mr-IN", "ta-IN") and payload.artifactType != "family":
        raise fail(422, "ARTIFACT_LOCALE_UNAVAILABLE", "This language is supported for family explanations.")
    translated = payload.locale != "en-IN" and payload.artifactType in ("operative", "family")
    if translated:
        db.execute(select(EvaluatorSession.id).where(EvaluatorSession.id == owner).with_for_update())
    case = lock_case(db, owner, case_id)
    view = approved_source(db, case, payload.revision)
    if payload.locale in ("mr-IN", "ta-IN") and case.mode != "live":
        raise fail(409, "LIVE_CASE_REQUIRED", "Use an approved live case for this language.")
    if case.mode == "live" and translated:
        existing = db.scalar(select(SampleReport).where(
            SampleReport.case_id == case.id, SampleReport.source_revision == payload.revision,
            SampleReport.locale == payload.locale, SampleReport.artifact_type == payload.artifactType,
            SampleReport.superseded_at.is_(None),
        ))
        if existing:
            return report_response(existing)
        if not live_available():
            raise fail(503, "LIVE_DISABLED", "Enable local live mode before generating a translated draft.")
        if not key:
            raise fail(422, "KEY_REQUIRED", "A request key is required to generate a translation.")
        family = payload.artifactType == "family"
        family_labels = {"procedure": "क्या किया गया", "laterality": "शरीर का पक्ष", "findings": "क्या देखा गया",
                         "complications": "क्या कोई समस्या देखी गई", "postoperative_plan": "आगे की योजना"}
        if payload.locale == "mr-IN":
            family_labels = dict(zip(family_labels, ("काय केले", "शरीराची बाजू", "काय दिसले", "काही अडचणी आल्या का", "पुढील योजना")))
        elif payload.locale == "ta-IN":
            family_labels = dict(zip(family_labels, ("என்ன செய்யப்பட்டது", "உடலின் பக்கம்", "என்ன காணப்பட்டது", "ஏதேனும் சிக்கல்கள் இருந்தனவா", "அடுத்த திட்டம்")))
        source = [{"key": field["key"], "label": family_labels[field["key"]] if family else LABELS[field["key"]][1],
                   "value": field["value"], "sourceFieldKeys": [field["key"]]}
                  for field in view["fields"] if not family or field["key"] in family_labels]
        reserve_provider_request(db, owner, "hindi_report", key, digest(f"{case_id}:{payload.revision}:{payload.artifactType}:{payload.locale}"))
        try:
            sections = hindi_report(source, plain=family, locale=payload.locale)
        except ProviderError as error:
            raise fail(error.status, error.code, str(error)) from None
        case = lock_case(db, owner, case_id)
        approved_source(db, case, payload.revision)
        report = db.scalar(select(SampleReport).where(
            SampleReport.case_id == case.id, SampleReport.source_revision == payload.revision,
            SampleReport.locale == payload.locale, SampleReport.artifact_type == payload.artifactType,
            SampleReport.superseded_at.is_(None),
        ))
        if report is None:
            report = SampleReport(id=uuid4(), case_id=case.id, source_revision=payload.revision, locale=payload.locale,
                                  artifact_type=payload.artifactType, origin="live", sections=sections)
            db.add(report)
    else:
        report = ensure_report(db, case, view, payload.locale, payload.artifactType)
    result = report_response(report)
    db.commit()
    return result


@app.post(PREFIX + "/cases/{case_id}/reports/{report_id}/approve", dependencies=[Depends(same_origin)])
def approve_report(case_id: UUID, report_id: UUID, payload: ReportApproval,
                   session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session)):
    case = lock_case(db, session.id, case_id)
    report = owned_report(db, case.id, report_id)
    approved_source(db, case, payload.revision)
    if report.source_revision != payload.revision or report.version != payload.version or report.superseded_at is not None:
        raise fail(409, "STALE_REPORT", "Review the report for the currently approved revision.")
    if report.reviewed_at is None:
        if report.artifact_type == "learning" and not payload.deidentified:
            raise fail(409, "DEIDENTIFICATION_REVIEW_REQUIRED", "Confirm that the learning notes contain no identifying information.")
        report.reviewed_at = datetime.now(UTC)
        if report.artifact_type == "learning":
            report.deidentified_at = report.reviewed_at
    result = report_response(report)
    db.commit()
    return result


@app.patch(PREFIX + "/cases/{case_id}/reports/{report_id}", status_code=201, dependencies=[Depends(same_origin)])
def edit_report(case_id: UUID, report_id: UUID, payload: ReportEdit,
                session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session)):
    case = lock_case(db, session.id, case_id)
    report = owned_report(db, case.id, report_id)
    view = approved_source(db, case, report.source_revision)
    if report.locale != "hi-IN" or report.artifact_type != "operative" or report.reviewed_at or report.superseded_at or report.version != payload.version:
        raise fail(409, "REPORT_LOCKED", "Only the current Hindi operative draft can be edited.")
    approved_values = {field["key"]: field["value"] for field in view["fields"]}
    current_values = {row["key"]: row["value"] for row in report.sections}
    if payload.values.keys() != current_values.keys():
        raise fail(422, "INVALID_REPORT_FIELDS", "Keep the report's source fields unchanged.")
    values = {key: value.strip() for key, value in payload.values.items()}
    for key, value in values.items():
        if not value or len(value) > 2500:
            raise fail(422, "INVALID_REPORT_TEXT", "Each report field needs text within the length limit.")
        if approved_values[key] is None or key in ("laterality", "side_specific"):
            if value != current_values[key]:
                raise fail(422, "PROTECTED_REPORT_FIELD", "Amend the approved note to change missing information or laterality.")
        elif sorted(re.findall(r"[+-]?\d+(?:[.,]\d+)?", value)) != sorted(re.findall(r"[+-]?\d+(?:[.,]\d+)?", current_values[key])):
            raise fail(422, "PROTECTED_REPORT_NUMBER", "Keep numeric values unchanged in the translation.")
    if values == current_values:
        return report_response(report)
    report.superseded_at = datetime.now(UTC)
    updated = SampleReport(id=uuid4(), case_id=case.id, source_revision=report.source_revision,
                           locale=report.locale, artifact_type=report.artifact_type, origin="reviewer",
                           version=report.version + 1,
                           sections=[{**row, "value": values[row["key"]]} for row in report.sections])
    db.add(updated)
    result = report_response(updated)
    db.commit()
    return result


@app.get(PREFIX + "/cases/{case_id}/reports/{report_id}/export", response_class=HTMLResponse)
def export_report(case_id: UUID, report_id: UUID,
                  session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session)):
    owned_case(db, session.id, case_id)
    report = owned_report(db, case_id, report_id)
    if report.reviewed_at is None or (report.artifact_type == "learning" and report.deidentified_at is None):
        raise fail(409, "REPORT_UNRELEASED", "Review and approve this report before exporting it.")
    return HTMLResponse(printable_report(report_response(report)), headers={
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
    })


class CaseQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    revision: int = Field(ge=1)
    question: str = Field(min_length=1, max_length=240)


@app.get(PREFIX + "/cases/{case_id}/timeline")
def case_timeline(case_id: UUID, revision: int = Query(ge=1), q: str = Query("", max_length=120),
                  session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session)):
    review = approved_snapshot(db, owned_case(db, session.id, case_id), revision)
    return {"revision": revision, "items": timeline(review, q)}


@app.post(PREFIX + "/cases/{case_id}/questions", dependencies=[Depends(same_origin)])
def case_question(case_id: UUID, payload: CaseQuestion,
                  session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session)):
    review = approved_snapshot(db, owned_case(db, session.id, case_id), payload.revision)
    return answer_question(review, payload.question)


@app.post(PREFIX + "/cases/{case_id}/question-transcript", dependencies=[Depends(same_origin)])
def transcribe_question(case_id: UUID, revision: int = Query(ge=1), audio: bytes = Depends(read_wav),
                        key: str = Header(alias="Idempotency-Key", min_length=1, max_length=128),
                        session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session)):
    owner = session.id
    db.execute(select(EvaluatorSession.id).where(EvaluatorSession.id == owner).with_for_update())
    approved_source(db, lock_case(db, owner, case_id), revision)
    try:
        duration = wav_length(audio)
    except ProviderError as error:
        raise fail(error.status, error.code, str(error)) from None
    if duration > 10_000:
        raise fail(422, "QUESTION_TOO_LONG", "Record a question up to 10 seconds long.")
    reserve_provider_request(db, owner, "question_transcript", key, hashlib.sha256(case_id.bytes + audio).hexdigest())
    try:
        question = " ".join(segment["text"] for segment in transcribe(audio, duration))
    except ProviderError as error:
        raise fail(error.status, error.code, str(error)) from None
    if len(question) > 240:
        raise fail(422, "QUESTION_TOO_LONG", "Shorten the recorded question or type it in.")
    approved_source(db, owned_case(db, owner, case_id), revision)
    return {"question": question, "revision": revision}


@app.post(PREFIX + "/cases/{case_id}/reports/{report_id}/speech", dependencies=[Depends(same_origin)])
def report_speech(case_id: UUID, report_id: UUID,
                  key: str = Header(alias="Idempotency-Key", min_length=1, max_length=128),
                  session: EvaluatorSession = Depends(require_session), db: Session = Depends(db_session)):
    owner = session.id
    db.execute(select(EvaluatorSession.id).where(EvaluatorSession.id == owner).with_for_update())
    case = lock_case(db, owner, case_id)
    report = owned_report(db, case.id, report_id)
    if report.reviewed_at is None or report.artifact_type != "family":
        raise fail(409, "SPEECH_UNRELEASED", "Approve the family explanation before generating audio.")
    if not live_available():
        raise fail(503, "LIVE_DISABLED", "Enable local live mode for provider read-aloud.")
    locale = report.locale
    punctuation = "." if locale == "ta-IN" else "।"
    text_body = "\n".join(f"{row['label']}{punctuation} {row['value']}" for row in report.sections)
    reserve_provider_request(db, owner, "report_speech", key, digest(str(report_id)))
    try:
        audio = synthesize(text_body, locale)
    except ProviderError as error:
        raise fail(error.status, error.code, str(error)) from None
    owned_case(db, owner, case_id)
    return live_audio_response(audio, None)


@app.post(PREFIX + "/cases/{case_id}/reports/{report_id}/share", status_code=201, dependencies=[Depends(same_origin)])
def share_report(case_id: UUID, report_id: UUID, session: EvaluatorSession = Depends(require_session),
                 db: Session = Depends(db_session)):
    case = lock_case(db, session.id, case_id)
    report = owned_report(db, case.id, report_id)
    if report.artifact_type == "operative" or report.reviewed_at is None or (
        report.artifact_type == "learning" and report.deidentified_at is None
    ):
        raise fail(409, "SHARE_UNAVAILABLE", "Approve an audience report before sharing it.")
    expires = min(datetime.now(UTC) + timedelta(hours=1), session.expires_at.replace(tzinfo=UTC))
    token = secrets.token_urlsafe(32)
    # Rotating a link invalidates its previous token.
    db.execute(delete(ReportGrant).where(ReportGrant.report_id == report.id))
    db.add(ReportGrant(id=uuid4(), report_id=report.id, expires_at=expires, token_hash=digest(token)))
    db.commit()
    return {"token": token, "expiresAt": utc_iso(expires), "audience": report.artifact_type}


@app.delete(PREFIX + "/cases/{case_id}/reports/{report_id}/share", status_code=204, dependencies=[Depends(same_origin)])
def revoke_share(case_id: UUID, report_id: UUID, session: EvaluatorSession = Depends(require_session),
                 db: Session = Depends(db_session)):
    case = lock_case(db, session.id, case_id)
    report = owned_report(db, case.id, report_id)
    db.execute(delete(ReportGrant).where(ReportGrant.report_id == report.id))
    db.commit()
    return Response(status_code=204)


@app.post(PREFIX + "/shared-report", dependencies=[Depends(same_origin)])
def read_shared_report(authorization: str = Header("", max_length=80), db: Session = Depends(db_session)):
    if not re.fullmatch(r"Bearer [A-Za-z0-9_-]{43}", authorization):
        raise fail(404, "SHARE_NOT_FOUND", "This report link is unavailable.")
    token = authorization.removeprefix("Bearer ")
    now = datetime.now(UTC)
    report = db.scalar(select(SampleReport).join(ReportGrant).join(Case, SampleReport.case_id == Case.id)
                       .join(EvaluatorSession, Case.session_id == EvaluatorSession.id).where(
                           ReportGrant.token_hash == digest(token), ReportGrant.expires_at > now,
                           EvaluatorSession.expires_at > now, SampleReport.reviewed_at.is_not(None),
                       ))
    if report is None or report.artifact_type == "operative" or (
        report.artifact_type == "learning" and report.deidentified_at is None
    ):
        raise fail(404, "SHARE_NOT_FOUND", "This report link is unavailable.")
    return {"locale": report.locale, "artifactType": report.artifact_type,
            "sections": [{"label": row["label"], "value": row["value"]} for row in report.sections]}
