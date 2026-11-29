# CliNote AI — Combined Specification

This is a snapshot of the [PRD](PRD.md), [SRS](SRS.md), and [master implementation instructions](AGENT_INSTRUCTIONS.md). Edit those source documents first.

# CliNote AI — Product Requirements Document

**Version 1.2 · Round 2 submission planning date November 29, 2026 IST**  
*Dictate an operative note. Hear the evidence behind each field.*

## Product and audience

CliNote AI turns a clinician’s postoperative dictation into a structured draft that can be checked against the original recording, corrected by voice or keyboard, and explicitly approved before sharing. The first workflow is an operative note. The broader product can later support clinical consultations using separately validated templates.

**Product judgment.** Voice-to-text and automatic notes establish the workflow. The feature worth demonstrating first is the clinician’s ability to hear where a disputed detail came from, speak a correction, and see its provenance before approval. One natural Hindi-English dictation and correction demonstrate why voice matters for this audience. The prototype must be understandable on its own in a browser, without a presenter or a judge account.

## Product vision · One recording, four audiences

CliNote AI is a multilingual surgical memory system. A surgeon intentionally records observations, starting with immediate postoperative dictation. A later, separately validated workflow can capture deliberate intraoperative observations. The system organizes what was documented into a searchable timeline, with source audio attached to the evidence available for each event.

| Audience | Output and release expectation |
|---|---|
| Surgeon | Structured operative report with source audio and visible clinician corrections. This is the submission slice. |
| Intern | De-identified learning notes derived from approved observations. A reviewer checks for identifying information before educational release. |
| Care team | Concise clinical handover showing documented observations, plans and open questions. A clinician approves the exact handover version. |
| Patient and family | A separate plain-language explanation, initially in Hindi, with clinician review of the exact language version and optional read-aloud after release. |

The Documentation Guardian asks for clarification when a term is uncertain and supports voice correction with explicit confirmation. Conversational Surgical Memory lets authorized users ask a spoken or typed question about an approved case and inspect evidence behind the answer. When the record cannot answer, it says the information is undocumented or unresolved. All four artifacts carry provenance to an approved observation or identified clinician correction.

| Persona | Job to be done |
|---|---|
| Dictating clinician | Capture a short note while details are fresh and find the source of any disputed field. |
| Reviewing clinician | Resolve omissions and contradictions, confirm replacements, and approve an exact version. For the prototype the same operator may perform both roles. |
| Judge | Try a fictional case with no credentials and see clearly which steps use fixtures versus live services. |
| Report reader | Read an approved report in English or Hindi, with visible provenance and clear review status. |

This is a fictional-data prototype for documentation. Clinical care, real patient records, ambient recording, decision support, EHR submission, real provider identity verification, and compliance claims are outside prototype scope.

## Workflows and acceptance

P0 is the submission slice. P1 is the hosted extension, released only after its own checks. P2 is finale or later scope.

| Product ID | Priority | Journey and acceptance | SRS |
|---|---|---|---|
| PR-01 | P0/P1 | From Cases, start a private sample with one action. In hosted live mode, acknowledge fictional-data use, record, stop, preview, discard or submit a short dictation. A denied microphone offers a verified upload option or the labeled sample. | FR-01–03 |
| PR-02 | P0/P1 | Open a structured draft with per-field transcript quotations. Select a timed quote to seek the original audio. Text-only evidence shows “Timing unavailable.” The timeline displays source order and labels offsets as recording time. | FR-03–05 |
| PR-03 | P0/P1 | The Documentation Guardian flags missing information, unsupported statements and conflicts. Selecting a flag opens the relevant field and evidence. The clinician resolves it without the system guessing a value. | FR-06 |
| PR-04 | P0/P1 | Select a field, speak a replacement or enter it by keyboard, preview the recognized replacement and reason, then confirm or cancel. Demo offers a brief prerecorded correction with the same confirmation path. History displays the prior value, new value and source. | FR-07 |
| PR-05 | P0 | Review the current draft and attest to its accuracy. Approval blocks on unresolved blocking flags or stale revisions. The approved snapshot opens read-only and any amendment creates a new draft. | FR-08 |
| PR-06 | P0/P1 | View the approved English note and request a Hindi report. Review the exact Hindi text beside the approved source before publishing it. Print or download the released language version. | FR-09 |
| PR-07 | P0 | Resume a case within its session, see history and delete synthetic case data. Show actionable recovery for provider timeouts, unsupported audio and expired sessions. | FR-01, FR-10, FR-11 |
| PR-08 | P0/P1 | Run a fresh checkout with one Compose command or open the HTTPS hosted judge link. Mode and availability appear before capture and on each generated result. | FR-12 |
| PR-09 | P2 | Listen to optional spoken prompts and reviewed report text. Add languages and richer timeline views after language-by-language verification. | FR-13 |
| PR-10 | P0 | Open the highlighted evidence conflict directly from the landing page and resolve it by sample voice correction in about a minute. | FR-14 |
| PR-11 | Next | Generate and separately approve a plain-language Hindi family explanation from the approved operative note. A released version may be read aloud when speech is verified. | FR-15, FR-13 |
| PR-12 | Later | Generate a clinical handover and de-identified intern learning notes from approved observations. Each has its own review and release workflow. | FR-15, FR-16 |
| PR-13 | Later | Search approved surgical events, open citations and distinguish stated event times from recording offsets. | FR-17 |
| PR-14 | Later | Ask a spoken or typed case question and receive an evidence-linked answer or an explicit undocumented result. | FR-18 |
| PR-15 | Later | Review ambiguous clinical terms and clarify by voice or keyboard with an explicit confirmation. | FR-19 |
| PR-16 | Later | Intentionally record an intraoperative observation with a visible capture state, after workflow and authorization validation. | FR-20 |

## First-minute judge walkthrough

| Target | What the judge sees |
|---|---|
| 0–10 seconds | Open the site and choose **Try the 60-second case**. The page says “Fictional recordings · Precomputed AI” and opens a private sample directly in review, with no microphone request. |
| 10–30 seconds | Play the recording from the highlighted **Laterality needs review** flag. Two conflicting quotes remain visible. Each plays its own spot in the same original clip. |
| 30–60 seconds | Choose **Try sample voice correction**, hear the short prerecorded Hindi-English correction, and see the replacement beside the prior draft. Confirm it and see the flag resolve, with the earlier quotes still accessible. |
| After the first minute | Approve the draft and show the English report. Open the Hindi version next if that increment is verified. Use **Record a fictional case** to show genuine microphone capture and spoken correction when live checks pass. |

The authored fixture is a fictional dictation that first says “left side” and later says “right side.” The correction clip deliberately resolves the discrepancy. Other required fields and the side-specific setting are populated with valid evidence and any necessary reviewer attestation is visible. Avoid ambiguous instructions like “tap any field” during the first run. Give the judge one obvious action at each step. Keep full dictation playback and manual exploration available.

## Interface and recovery

- **Cases** shows mode, start/resume actions, expiry, and a sample option. **Capture** shows an explicit mic start, timer, recording indicator, stop, replay, discard and submit. Keep the clip available for recoverable failures within the session. Release microphone tracks on stop and navigation.
- **Review** pairs transcript and player with editable field cards, Guardian flags, and correction history. On narrow screens use stacked sections with anchors from field to source. Show recording-time offsets only when available. Distinguish original source, clinician amendment and missing values in text as well as color.
- **Correction** uses the already selected field as its target. Show the raw recognized text, replacement, previous value and reason. Offer confirm, cancel, retry and typing. Voice input cannot approve a note.
- **Reports** shows source revision, language, approval status, and a side-by-side translation review. Unreleased text is clearly labeled Draft and cannot use the final export action.
- Use a light slate background, navy text, teal primary actions and amber review states with strong contrast. Keep playback and critical actions keyboard accessible, announce asynchronous progress, manage focus after dialogs and support mobile and Devanagari rendering.

## Measures and cut line

| Measure | Submission target |
|---|---|
| Fresh judge setup | A tester following the README reaches the seeded screen without secrets or manual setup beyond Docker. |
| End-to-end completion | One scripted run completes capture replay, evidence inspection, correction, approval and English/Hindi export. |
| Provenance | Every populated field in the scripted approved case has valid source evidence or a clearly identified clinician amendment. |
| Approval integrity | All stale approval, unresolved blocker and cross-session scenarios in the acceptance suite fail safely. |
| First value | Target first evidence playback within 30 seconds and confirmed correction within 60 seconds. Observe at least two first-time testers without coaching. Log each run and any failed step. |
| Product comprehension | Ask what changed and who approved it. Record answers verbatim or with consented notes. Publish observed results only. |
| Impact hypothesis | Compare time to find the evidence and resolve the same contradiction from a plain transcript versus CliNote AI, using equivalent fictional scripts and alternating order if evaluating both with the same person. Report sample size and individual times. Claims about clinical accuracy or time savings require evidence. |
| Live readiness | Run the synthetic voice script on staging and record the supported browser, format, locale, elapsed time and limitations. |

Ship in this order. First, protect the sample path through approval and English export. Next, secure a real hosted run with mic recording and a separately spoken correction in a verified locale. Then add the reviewed Hindi report and complete the sample’s bilingual path. The full P0 specification still includes Hindi and deployment checks. If the cutoff forces a reduced submission, hide unfinished actions and name the missing requirements in the verification report. Keep TTS, advanced timeline views, rich dashboards and custom PDF infrastructure out of the submission sprint.

If the submission slice passes early, the first optional expansion is the reviewed Hindi family explanation. A translated operative report and a plain-language explanation serve different readers and have distinct release actions. Subsequent releases add handover, learning notes, searchable events and case Q&A. Demonstrate only verified features as working and label the remaining roadmap explicitly.

## Assumptions and source

- **A-01** English and Hindi are the first report languages. Hindi-English speech is a validation target. Clinician workflow, report wording and translation quality require review before any real use.
- **A-02** The current public Round 2 schedule says submit November 29. Plan to that date until the signed-in portal confirms the exact time or an extension. Gate entry on matching the actual Round 2 statement, evaluation rubric and Wispr usage rules. The public page describes building with Wispr Flow and places round-specific criteria in the round details. It does not establish a runtime Wispr requirement. Keep Compose in the project deliverables. [Organizer event page](https://hackos.scaler.com/wispr/)
- **A-03** A synthetic evaluator session stands in for a reviewer identity. The approval means the operator attested to a prototype snapshot.
- **A-04** This handoff specifies a separate CliNote AI project. It lives in this workspace for delivery.
- The [referenced planning chat](chatgpt-conversation://6b050cf3-f824-83ee-a10a-53dd4f62bbb6) supplies the product name, concepts and deployment plan. See [SRS](SRS.md) for provider verification and [implementation instructions](AGENT_INSTRUCTIONS.md) for stage gates.

---

# CliNote AI — Software Requirements Specification

Version 1.2 · November 29, 2026 IST submission planning date · [Product scope](PRD.md) · [Build gates](AGENT_INSTRUCTIONS.md)

## Architecture and execution model

React, TypeScript and Tailwind SPA → same-origin HTTPS `/api/v1` → FastAPI routes → domain services → SQLAlchemy 2.x / PostgreSQL, managed through Alembic. FastAPI calls provider adapters for live speech recognition, Gemini extraction and translation, and optional TTS. Demo adapters read versioned fictional assets and structured outputs. Both modes go through the same validation, state transitions, access checks and transactions. Use Vercel for the web client with a same-origin API rewrite to Render, and managed PostgreSQL (Supabase candidate). Validate cookie, Range forwarding, body limits and request deadlines across the actual ingress before declaring live ready.

Start as a modular monolith. PostgreSQL stores bounded prototype audio to make access checks, media lifecycle and deletion atomic without a separate storage service. Page case and history lists. Return the bounded transcript in one review response and serve audio byte ranges. Use bounded request/response provider work with per-call deadlines and limited concurrency. Keep external calls outside database transactions. Later long recordings and sustained load call for private object storage plus durable workers behind the same interfaces and a reviewed migration. No vector search is required for direct evidence references.

## Functional requirements

| ID | Priority | Required behavior | Tests |
|---|---|---|---|
| FR-01 | P0 | First-party anonymous synthetic evaluator session, private case list, explicit acknowledgment before live capture, isolated case reads/writes, deletion, expiry. | T01/T09 |
| FR-02 | P0/P1 | Replay bundled dictation in demo. Hosted live records via explicit mic control and supports upload of validated media. Enforce independent server limits. | T02/T09 |
| FR-03 | P0/P1 | Normalize and persist original transcript in sequence. Preserve original text, input origin, and optional provider times. | T02/T03 |
| FR-04 | P0/P1 | Gemini or fixture emits structured candidate fields. Validate schema and references server-side before committing a complete draft. | T03 |
| FR-05 | P0 | Show immutable transcript citations, seek audio when time exists, and provide a source-order timeline. | T03 |
| FR-06 | P0 | Compute and display missing-required, unsupported and contradictory documentation flags. Recompute after each draft revision. | T04 |
| FR-07 | P0/P1 | Preview a voice or typed replacement, then atomically confirm or cancel. Store exact before/after, evidence origin, actor and reason. | T05/T06 |
| FR-08 | P0 | Approve only the current unblocked revision after attestation. Preserve approved snapshots and allow explicit amendment. | T06 |
| FR-09 | P0/P1 | Render English from the approved source. Gate Hindi publication on review of a translation bound to the approved source and its own exact version. Release printable HTML and browser PDF printing. | T07 |
| FR-10 | P0 | Expose chronological, attributable transition and correction history. | T05/T06/T09 |
| FR-11 | P0 | Recover from timeouts, quota errors, unavailable microphone, invalid provider output and stale state while preserving previously committed data. | T06/T08 |
| FR-12 | P0/P1 | Report active mode, currently enabled features and generated output origin. Keyless demo is reproducible. Live requires health/config checks and never substitutes fixture data silently. | T08/T10 |
| FR-13 | P2 | Optional TTS for fixed prompts or released report text. Preserve visible text when speech is unavailable. | T11 |
| FR-14 | P0 | Single-action sample start leads to highlighted evidence and the correction path, with labeled seed and no microphone permission prompt. | T12 |
| FR-15 | Next/Later | Derive family explanations, handovers and learning notes as distinct audience-specific artifacts, each sourced from an approved revision and separately approved before release. | T13 |
| FR-16 | Later | Require human de-identification review before educational release. Restrict access to original audio and identifying source material. | T14 |
| FR-17 | Later | Search approved events within an authorized case. Preserve documented event time separately from recording offsets and expose available provenance. | T15 |
| FR-18 | Later | Answer spoken or typed questions about an approved case using authorized evidence. Return an explicit undocumented or unresolved result when support is absent or conflicting. | T16 |
| FR-19 | Later | Flag uncertain clinical terminology with its source span. Let a clinician clarify via the existing confirmation workflow. | T17 |
| FR-20 | Later | Support intentional intraoperative capture after validating operator workflow, recording permissions and visible capture controls. | T18 |

## Data model

Use UUID primary keys, UTC `timestamptz`, restrictive state checks and explicit foreign keys. Mandatory columns unless marked `?`. Store server-generated UTC timestamps and immutable provider provenance. Use foreign keys scoped by case/session where IDs cross tables, or join and verify case ownership transactionally. Cascade case deletion to all related content and metadata.

| Table | Minimum columns and integrity |
|---|---|
| sessions | id, token_hash unique, acknowledged_at?, created_at, expires_at; expiry index. |
| cases | id, session_id FK, title, mode demo/live, state, current_revision_no?, created_at, updated_at; index (session_id, updated_at desc, id desc). |
| recordings | id, case_id FK, role dictation/correction, origin fixture/live, content_type, duration_ms, payload bytea, sha256, created_at; one finalized dictation per case. |
| transcripts | id, recording_id unique FK, provider, model_or_fixture_version, locale, created_at. |
| segments | id, transcript_id FK, seq, text, start_ms?, end_ms?; unique (transcript_id, seq), both times null or 0 ≤ start < end ≤ duration_ms. |
| revisions | id, case_id FK, number, parent_number?, origin fixture/live/amendment, template_version, created_at, approved_at?, approved_by_session_id?; unique (case_id, number), prior revision same case, one current pointer on cases. |
| revision_fields | id, revision_id FK, field_key, value?, source_kind transcript/clinician/unknown, current_correction_id?; unique (revision_id, field_key). |
| citations | id, revision_field_id FK, segment_id FK, quote_start, quote_end; unique by field, segment and offsets; bounds validated server-side. |
| flags | id, revision_id FK, field_key, code, severity blocking/info, cited_segment_ids JSONB, description_code; unique (revision_id, field_key, code). |
| corrections | id, case_id FK, base_revision_no, field_key, proposed_value, raw_input, input_method voice/keyboard, recording_id?, reason?, previous_value?, status proposed/confirmed/cancelled, confirmed_revision_no?, actor_session_id FK, created_at, decided_at?. |
| reports | id, case_id FK, source_revision_no, locale en-IN/hi-IN, version, content JSONB, origin template/fixture/live/reviewer, state draft/released/superseded, reviewed_by_session_id?, reviewed_at?, created_at; unique (case_id, source_revision_no, locale, version); at most one currently released row per source and locale. |
| audit_events | id, case_id FK, actor_session_id?, action, object_id, revision_no?, request_id, created_at; index (case_id, created_at, id); append-only through application. |
| operations | id, session_id FK, case_id? FK, route, idempotency_key, input_hash, state pending/completed/failed, lease_until?, response_status?, resource_ref?, created_at; unique (session_id, route, idempotency_key). Avoid duplicating clinical content in response cache. |
| quota_windows | scope (session/ip/global), scope_key, window_start, calls, expires_at; composite primary key (scope, scope_key, window_start). Store a keyed hash for IP scope and purge expired counters. Enforce the three limits in one transaction before paid work. |

Version 1 field registry uses string or null for procedure, laterality, indication, findings, complications, specimen and postoperative_plan. Store typed field values in JSONB. Procedure, findings and complications are required. The clinician must record a yes/no value for `side_specific` before approval, and laterality is required when it is true. Absent statements stay null. An explicit negative such as “no complications” is a value with provenance. Display unknown optional fields as “Not documented.” No diagnosis, dosage or advice is synthesized.

## State, consistency and provenance

- Case path `new → processing → review → approved`. Processing failure returns to `new` and retains the private uploaded dictation for retry. Amendment from approved appends a draft, moves to review and retains the preceding approval. Any discard uses case deletion. Use an operation lease with a fencing token (operation ID plus rotating lease timestamp) to prevent a late worker from publishing after reclamation; reconcile expired processing state on retry or case read. Commit transcript, fields, flags and draft together after validation.
- All substantive draft edits create a new revision. Lock the case row and compare the supplied revision to its current revision before writing. Confirmed corrections create revision, flag recomputation and audit in one transaction. Cancel only updates the proposal. Stale proposals cannot commit and must be recreated against current text. Approval locks the case, validates attestation and checks blockers for the exact revision, records reviewer and creates English release in one transaction. Prior snapshots and exports stay versioned and identifiable. Approval does not publish Hindi automatically.
- Adapters expose `transcribe(bytes, mime, locale) -> segments`, `extract(segments, template) -> candidates`, `translate(canonical_report, locale) -> keyed text` and optionally `synthesize(text, locale) -> audio`. Persist provider/model, origin, and template version. Feed extraction only transcript text and opaque segment IDs. Structured output uses known field keys, nullable values, citations with segment ID and exact quote, and optional conflict candidates with separate citations. Treat transcript instructions as data. Reject malformed schemas; reject unknown source references and discard unsupported field candidates while creating a blocker. Never turn a model-supplied offset into an audio timestamp.
- The backend resolves quotes to unique exact substrings using Unicode code-point indices, start inclusive and end exclusive. An ambiguous repeated quote needs a longer unique excerpt. Return the resolved quote directly for browser highlighting. Validate audio-relative timing from the STT adapter against media duration. Missing, invalid or unverified times become null. Chunk times seek to the enclosing segment and UI labels that precision. Corrections link to their own speech or keyboard provenance and preserve the original draft values and quotes in history.
- Guardian rules are deterministic for required fields and unsupported citations. Flag competing model candidates only if both have validated evidence; the seed must exercise a conflict. Clinician resolution uses a confirmed amendment with a reason, including an explicit selection when evidence conflicts, and keeps prior evidence visible. Require replacement of unsupported required values. Optional unsupported values can be explicitly cleared with a reason. Show that the Guardian is a review aid. Valid quotation boundaries do not prove semantic support.
- English report uses structured source values and fixed headings. Hindi uses a key-preserving translation of an approved snapshot with permitted labels and a reviewable draft. Reject changed structure and mismatches in protected names, numbers, units, and enumerated laterality where feasible. The reviewer checks negation, meaning and terminology. Store reviewer edits as a new immutable content version before separate confirmation. Precomputed Hindi applies only to an exact canonical fixture match; otherwise demo reports language unavailable for that amended source. Keep the scripted fixture correction path translatable.

## HTTP contract

All paths below are relative to `/api/v1`. JSON unless noted. UUID identifiers. Dates UTC ISO 8601; timestamps integer ms relative to media. Reject unknown input keys. All resources except health, capabilities and session creation require a valid session. Cross-session object IDs yield 404. Mutation endpoints other than session creation require a same-origin check; require `Idempotency-Key` for creation, processing, proposal, confirmation, approvals and report generation/edit operations. Repeated keys with matching payload return the original outcome or current resource reference, pending duplicate returns 409, changed payload returns 409. Retry a timed-out call with the same key; after explicit retryable failure allow a new key. Scope records to sessions and enforce uniqueness in the database.

| Method and path | Request | Success |
|---|---|---|
| GET /health/live, /health/ready | — | 200 `{status}`; ready returns 503 if database/schema or required configuration unavailable. No paid probes here. |
| GET /capabilities | — | 200 `{mode, liveAvailable, recordingMimeTypes, captureLocales, reportLocales, maxRecordingMs, maxCorrectionMs, maxBytes, ttsAvailable}`; lists only validated capabilities. |
| POST /session | `{acknowledged:true}` | 201 `{expiresAt}`, session cookie; a valid existing session is reused. |
| POST /cases | `{kind:"sample"|"live", title?}` | 201 Case; sample begins new with fixture available. Live kind requires live mode. |
| GET /cases | `limit` default 20 max 50; opaque cursor | 200 `{items:Case[],nextCursor}` sorted by updatedAt/id descending with keyset cursor. |
| GET /cases/{id} | — | 200 Case. |
| DELETE /cases/{id} | — | 204, including a repeated deletion of a missing ID with a valid session. |
| POST /cases/{id}/dictation | multipart `audio` and `locale` for live or JSON `{fixtureId}` for sample; JSON `{retry:true}` reuses persisted dictation | 200 Review after transcription and extraction, retryable error on bounded processing failure. A second distinct dictation requires a new case. |
| GET /cases/{id}/review | optional `revision`, defaults current | 200 Review; 409 if absent. |
| GET /cases/{id}/audio/{recordingId} | optional single `Range: bytes=...` | 200 or 206 bytes with content type, Length and Accept-Ranges, Content-Range on 206; 416 on invalid/unsatisfiable range. |
| POST /cases/{id}/corrections | JSON `{revision,fieldKey,text}` or sample `{revision,fieldKey,fixtureId}`, or multipart `revision,fieldKey,audio,locale` | 201 Proposal; accepted type is parsed by selected field. |
| POST /cases/{id}/corrections/{proposalId}/confirm | `{revision,replacement,reason}` | 200 Review; store original proposed text even if edited before confirming. |
| POST /cases/{id}/corrections/{proposalId}/cancel | empty JSON object | 200 Proposal with cancelled status. |
| POST /cases/{id}/approve | `{revision,attested:true}` | 200 Review with approved status. |
| POST /cases/{id}/amend | `{revision,reason}` | 201 Review for a new draft copied from current approved source. |
| GET /cases/{id}/history | same pagination convention, ordered by creation and ID descending | 200 `{items:Event[],nextCursor}`, including correction details scoped to actor's case. |
| GET /cases/{id}/reports | required `revision` | 200 `{items:Report[]}`, report metadata and content for that source. |
| POST /cases/{id}/reports | `{revision,locale:"hi-IN"}` | 201 Report draft; reuse existing active draft for same source. |
| PATCH /cases/{id}/reports/{reportId} | `{version,sections}` | 201 Report with next version and fresh approval required. |
| POST /cases/{id}/reports/{reportId}/approve | `{revision,version,attested:true}` | 200 Report released; require selected source is currently approved and version is current for that source/locale. |
| GET /cases/{id}/reports/{reportId}/export | — | 200 escaped printable HTML with provenance and reviewer attestation, or 409 if unreleased. |
| POST /cases/{id}/speech | P2; `{promptId,locale}` or `{reportId}` | 200 audio; fixed allowlisted prompt or released report. |

- **Case** `{id,title,mode,state,currentRevision,createdAt,updatedAt}`.
- **Review** `{case,revision,status,origin,approvedAt,recordingId,segments,fields,flags}`. Segment `{id,seq,text,startMs,endMs}`. Field `{key,value,sourceKind,citations,correctionId}`. Citation `{segmentId,quote,startChar,endChar}`. Flag `{code,fieldKey,severity,segmentIds}`.
- **Proposal** `{id,revision,fieldKey,method,origin,rawInput,replacement,status,recordingId}`, with origin keyboard or the linked recording's fixture/live origin. **Event** `{id,action,objectId,revision,actor,createdAt,details}` where correction details expose before/after, reason and method. **Report** `{id,sourceRevision,locale,version,origin,status,sections,reviewedAt}` where sections is an ordered array of `{key,label,value}`.
- Error envelope `{error:{code,message,requestId,retryable,details?}}`. Use 401 expired, 403 origin mismatch, 404 missing/foreign, 409 stale/blocked/duplicate in flight, 413 size, 415 media type, 422 invalid input or unreadable media, 429 quota with Retry-After, 502 invalid upstream, 503 disabled/unavailable, 504 timeout. Include current revision or safe field keys on conflicts where applicable. Filter upstream details and never echo submitted sensitive content in errors or logs.

## Sample launch and evidence playback

- The web client’s **Try the 60-second case** action runs session creation, sample creation and fixture dictation through the existing API. Reuse request keys on transport retry and resume partial progress within the page. If initialization fails, show retry and a clear status. Render the resulting Review with the fixture laterality conflict focused. The back button leads to the case workspace. Do not prompt for microphone access during this flow.
- A citation button announces field and offset and plays from its validated start to its end on the shared player. Wait for media metadata before seeking, handle seek/play rejection and stop at the segment boundary. Use one player so changing citations cannot overlap playback. Untimed citations open the quote with a “Timing unavailable” message and offer full recording playback.
- Preserve fixture/live origin for proposals and reviews. The sample correction uses the same preview and revision checks as recorded corrections. Confirming it clears the active conflict flag only on the new revision. This revision still exposes the prior contested quotations through history. Keep the confirm action explicit even when the replacement exactly matches one quote.

## Non-functional and security requirements

| ID | Requirement and release check |
|---|---|
| NFR-01 | Hosted synthetic data only, acknowledgment before capture and every new session. No real names or IDs in fixtures. Use random opaque 256-bit session tokens, hashed on the server, HttpOnly, SameSite=Lax and Secure on HTTPS. Local loopback HTTP may omit Secure. Check Origin against configured exact UI origin for unsafe methods, including session creation. Set private/no-store cache headers for all scoped content, deny framing, set CSP and escape output. |
| NFR-02 | No `.env`, `.env.example`, Compose env_file, or committed secrets in CliNote AI. Ignore `.env*`; document configuration names in README. Render runtime secrets include DATABASE_URL, GEMINI_API_KEY and SARVAM_API_KEY. Public mode, origin and limits are non-secret settings. Never expose keys in frontend settings, artifacts, images, logs or provider errors. Scan tracked files and available history before submission. |
| NFR-03 | Initial caps are 30 seconds/5 MiB for dictation; 10 seconds/5 MiB for correction. Verify content, parse media duration server-side, reject invalid and unsupported containers before paid calls. Stream uploads with a hard request cap and temporary cleanup. Limit hosted processing to 5 per session and 20 per trusted client IP per hour plus a deployment-wide hourly spend/request cap, configured against provider quota. Use shared atomic counters in Postgres; trust forwarding headers only from the configured ingress. |
| NFR-04 | Aim for sample actions under 2 seconds on documented test hardware. Cap provider processing by measured ingress deadlines, with a proposed 25-second end-to-end deadline subject to verification. Apply deadlines and concurrency caps, disable expensive work when budget exhausted. Track latency and error counts by stage without content. |
| NFR-05 | Expire sessions after 24 hours; delete their data within one additional hour via scheduled purge or equivalent verified operational mechanism. Case deletion cascades immediately from the active database and invalidates playback. Document hosting backups and provider retention separately. Never promise downstream deletion without verification. |
| NFR-06 | Keyboard-accessible controls, live announcements, visible focus, responsive review and Hindi font coverage. Test keyboard approval, microphone denial and mobile viewport. |

## Deployment and verification

- Default Compose includes PostgreSQL on a private network with local-only database bootstrap (e.g. isolated trust auth with no published DB port), migration and idempotent fixture initialization, API, and a same-origin web proxy bound to loopback. Pin service images and dependencies, wait for DB then run migrations before readiness, keep fixture seed versioned, and publish the UI URL in README. Clean start with `docker compose up --build`; demo works without outbound AI access once built. Demo fixtures must contain recorded audio, matching timed quotes, a correction clip and the two reviewed outputs.
- Hosted live uses HTTPS, private runtime variables, a staging migration step, verified same-origin proxy or equivalent reviewed ingress, request limits and a separately labeled sample path. Check a cold start, mobile and desktop capture, provider errors and audio seeking as an external evaluator. No credentials are required from the judge. Optional local live settings may come from environment injection without files.
- **V-01 Sarvam STT.** Docs describe code-mixed output and chunk-level timestamps. Unverified for the chosen endpoint/model combination, actual browser MIME, Hindi-English clinical terminology, timestamp accuracy and account limits. Probe with a fictional mixed-language clip, explicit negatives and a laterality correction. If timing fails, show transcript-only citations. If MIME fails, use a verified format or disable live capture for that client. [Sarvam STT overview](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/overview) · [Saaras model documentation](https://docs.sarvam.ai/api/api-guides-tutorials/models/saaras)
- **V-02 Gemini.** Structured outputs are documented. Pin and test the available model and schema subset, schema refusal, schema-valid false facts, and Hindi translation preservation. Validated schema shape cannot substitute for citation and reviewer checks. Disable live feature on unexplained validation failures. [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output)
- **V-03 Sarvam TTS.** Bulbul documents both target languages. Model/voice access and pronunciation of names, numbers and mixed content remain unverified. Keep visible text as the baseline. [Bulbul model documentation](https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul)
- **V-04 Hosting and contest.** Verify quotas, supported media and request limits end to end. Verify submission cutoff, local-live, Wispr and artifact rules in the organizer portal. See PRD A-02.

## Verification matrix

| Test | Required scenarios |
|---|---|
| T01 Sessions/API | Create, resume, list, paginate, isolate and delete cases; validate same-origin mutation and stale cookie behavior. |
| T02 Capture | Sample replay; stop/discard; denied mic recovery; enforce duration, MIME and bytes; playback partial and invalid byte range. |
| T03 Extraction/evidence | Valid fixture and provider stub; null facts; unknown field/segment; ambiguous quote; Unicode offsets; untimed/out-of-bounds chunks; prompt-like transcript; provenance from field to audio. |
| T04 Guardian | Missing required, unsupported optional, laterality conflict, resolution and recomputation; retain original evidence. |
| T05 Corrections | Voice fixture and keyboard; visible preview; cancel; edited replacement; reason required; immutable history. |
| T06 Concurrency | Duplicate request, key reuse with changed input, expired lease/late completion, rollback, simultaneous conflicting edits/approve, stale proposal and amendment preserving approved snapshots. |
| T07 Reports | English auto-release, Hindi draft block, protected-token mismatch, edited Hindi stale approval, valid approval and printable Unicode; mismatched fixture source unavailable. |
| T08 Providers | Timeout, malformed output, 429, missing keys, readiness and retry, no hidden fixture substitution. |
| T09 Isolation/limits | Cross-session media/report/history denial, expiry and purge, file validation, XSS-safe export, no content in logs, rate caps under concurrent requests. |
| T10 Repro/deploy | Clean Compose build and migration, API disconnected from AI providers, full scripted judge flow and restart persistence; synthetic hosted smoke with verification log. |
| T11 Speech | If enabled, valid locales and permitted inputs, graceful text fallback and limits. |
| T12 Judge first run | From a fresh browser, enter the sample in one click, verify no microphone prompt, reach the highlighted conflict, play both distinct time ranges, preview and confirm the sample voice correction, and confirm prior evidence is still reachable. Observe timing with first-time testers and log results. Repeat with a failed initialization and retry. |

Use unit tests for Guardian, provenance, field and state rules, contract tests with deterministic adapters, integration tests on real PostgreSQL for constraints, rollback and contention, and browser acceptance for both judge paths. Record pass/fail and verification evidence per ID. Live smoke tests are opt-in with private injected credentials.

## Staged surgical memory requirements

These contracts guide future modules and require their own implementation gates. Adopt role-based authorization and case membership before sharing beyond an isolated evaluator session. Authorize each artifact, event, answer and media request independently. Test cross-role and cross-case denial. Real clinical capture and release require workflow validation and a separate privacy review.

- **Audience outputs.** Extend reports with an artifact type (`operative`, `family`, `handover`, `learning`) and version by case, approved source revision, type and locale. Each generated clinical claim stores references to source fields or confirmed corrections. Retain those references server-side when an audience cannot access raw evidence. Create through the report API with a validated type and locale. Reuse versioned review and approval, with publication authorization checked again on export and playback. A new source revision creates a new draft and leaves prior versions identifiable.
- **Family explanation first.** Render what was documented in everyday language. Preserve uncertainty and negation. Keep follow-up statements tied to the approved source and avoid adding recommendations. Review the exact Hindi wording beside the approved clinical source before release. Read-aloud, if verified, uses the exact released text and offers a readable fallback.
- **Handover and education.** Handover separates approved observations, documented plans and outstanding questions. Learning notes include only approved observations permitted for educational sharing. Run identifier checks and require human de-identification review of text and export metadata. Learner views cannot play original recordings or open raw transcripts. Keep evidence references available to authorized reviewers.
- **Timeline.** Store each approved event with its source revision, description, optional documented event time and precision, and citations. An audio offset is never a proxy for event time. Render unknown times explicitly and organize untimed items by source sequence. Start with case-scoped text search through `GET /cases/{id}/timeline?revision=&q=`, with paginated event results and permission-checked citations.
- **Conversational memory.** Proposed `POST /cases/{id}/questions` accepts an approved revision and question text. Optional speech recognition produces a preview of the text before submission. Retrieve only authorized evidence within that case and return `{revision,status,answer,citations}` with status `answered`, `undocumented`, or `unresolved`. For every answered clinical claim require validated evidence from the pinned revision. Treat recorded text and questions as untrusted inputs. Answers cannot mutate the clinical record or release an artifact.
- **Ambiguity and capture.** Terminology flags cite the uncertain phrase and preserve the raw speech. A clarification follows the same selected-field preview and explicit confirmation path. For intraoperative use, validate deliberate start and stop, visible capture state, media handling and a way to recover interrupted recordings before enabling the workflow. Ambient recording remains outside scope.

| Test | Staged acceptance |
|---|---|
| T13 | Verify the three additional output types, evidence for every clinical claim, exact-version review, and Hindi plain-language wording with retained negation. Verify draft export denial. |
| T14 | Exercise identifiers in text and metadata, block education release pending human review, and deny learner access to original evidence media. |
| T15 | Verify searchable approved events, unknown event time, and separation of event time and recording offset. Check private case isolation. |
| T16 | Verify cited answers, undocumented and unresolved responses, typed and speech-preview paths, and denial of cross-case or cross-role evidence. |
| T17 | Flag an uncertain term, preview and confirm a clarification, and preserve the original phrase in history. |
| T18 | Verify deliberate start/stop, visible capture state, permission denial and interruption recovery in the validated recording environment. |

## Proposed architecture decisions

### ADR-01 · Shared application with two execution modes

- **Context** — Judges need a credential-free local workflow and the team wants a hosted live evaluation.
- **Decision** — Share validation and persistence across fixture and live provider adapters. Require visible origin and explicit entry to the sample workflow.
- **Consequences** — The whole workflow runs offline after its initial build, while live readiness depends on separately measured provider behavior. Fixture maintenance includes matching transcripts, audio and approved translations.
- **Alternatives considered** — Hosted-only would remove local reproducibility. Local models would introduce hardware and model validation work before the deadline.

### ADR-02 · Immutable review and approved source snapshots

- **Context** — Corrections and simultaneous actions can invalidate evidence or silently change a reviewed report.
- **Decision** — Store immutable draft revisions and approval-bound report versions. Use transaction locks and exact version checks.
- **Consequences** — Historical values remain inspectable and stale submissions fail predictably. Storage grows with edits and depends on tested expiry and deletion.
- **Alternatives considered** — Mutable notes with a separate activity log simplify writes but make exact snapshot reconstruction and version verification harder.

## Local live milestone implementation notes

The current local integration adds POST /cases/{id}/live-dictation and POST /cases/{id}/live-correction?revision= under /api/v1. Each accepts an audio/wav body, requires a session, a matching Origin and an idempotency key, and enforces server-side WAV validation. The correction endpoint returns a laterality proposal. Its review and audio endpoints retain ownership checks. Live approval currently releases English only. The target hosted controls and remaining product modules in this SRS are staged requirements.

Sarvam segment timestamps are used only when they align with the supplied transcript and media duration. The model may return a whole-clip segment. Actual account/model access and recording compatibility remain unverified. [Sarvam REST reference](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe) · [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output)

## Integrated prototype implementation notes

The implemented case timeline and questions use the exact approved revision and validated transcript or correction references. Unsupported field topics return undocumented. Original recording offsets remain separate from unstated event times. The prototype accepts explicit simulated intraoperative or postoperative context and handles deliberate start and stop or microphone interruption. Clinical workflow validation remains outside the fictional release.

Audience report permissions apply to one released artifact per expiring link. Report readers receive only the approved text and audience label. This does not establish the reader’s legal or clinical identity. View links may be revoked. Live educational output uses approved field presence to choose fixed prompts without copying dictation text.

Hindi report drafts and live family explanations require independent review. Hindi operative text edits create versioned drafts and invalidate the previous draft for publication. Source-approved revisions remain available when a newer amendment is started. Released family text supports local Hindi browser voices or the configured Sarvam read-aloud provider.

Local integration and the keyless browser walkthrough passed. The hosted templates require a real HTTPS deployment and configured PostgreSQL and vendor accounts for their ingress and paid-call smoke tests. Docker startup remains deferred. See [local setup](../README.md) and [hosted evaluation setup](../HOSTING.md).

---

# CliNote AI — Master Implementation Instructions

Use this file as the build prompt for Antigravity or another coding agent. Read [PRD.md](PRD.md) and [SRS.md](SRS.md) in full before editing. Plan for the publicly listed November 29, 2026 submission date in IST and check the exact team cutoff in the portal. Build the judge’s first-minute evidence and voice correction experience inside the end-to-end approval flow.

## Working agreement

1. Start in a dedicated CliNote AI project with its own Git history and runtime configuration. Inspect the current directory and applicable repository guidance before creating files. If the destination or a material architecture change is unresolved, document the decision needed before implementing it.
2. Work in small, testable module milestones. Explain each module's data flow, why the design fits, what can fail and what changes at scale. Wait for the user's review before starting the next module. Use available time within the current milestone for verification and handoff.
3. Use React, TypeScript, Tailwind, FastAPI, SQLAlchemy 2.x, Alembic and PostgreSQL. Integrate Gemini and Sarvam only through server adapters. Explain and get approval for additional packages or architecture changes. Keep role and mode checks in server services. Put UI and API error codes under contract tests.
4. Treat clinician and model text as untrusted data. Require evidence per extracted field. Preserve immutable history and require explicit approval. Use fictional fixtures for all workflows and provider probes. Keep keys in private runtime settings. Apply the no-file secret policy in SRS NFR-02, including setup instructions and CI.
5. Before each milestone sign-off update the CliNote AI project's `PROGRESS.md` with requirement IDs, changed files, actual verification results and the next gate. Record major decisions in `DECISIONS.md` with Context, Decision, Consequences and Alternatives Considered. Update API and architecture docs when the design changes. Never claim tests, deployment or provider capabilities you did not verify.

## Milestones and gates

| Stage | Target | Build and verify before advancing |
|---|---|---|
| 0 · Validate | Nov 28 | Confirm dedicated project location. Read the actual Round 2 problem statement, rubric, submission cutoff and Wispr requirements. Map each criterion to a demo step, acceptance test or artifact and flag gaps. If CliNote AI does not fit the statement, get the user's decision before building. Record the actual use of Wispr in development as required. Add runtime integration only if required and supported. |
| 1 · Foundation | Nov 28 | Scaffold, create Compose health and migration chain, add session, scoped case API, local-only DB, and reproducible fictional audio fixture. Verify T01 and clean startup without secret files. |
| 2 · Capture and evidence | Nov 28–29 | Replay fixture, run fixture adapters through production validation, open structured review and seek actual audio. Add source-order timeline and Guardian. Verify T02–T04 before polishing. |
| 3 · Correction and approval | Nov 28–29 | Add selected-field voice fixture, confirmation and cancellation, history, revision checks and attestation. Release English from the approved snapshot. Verify T05–T06 and English in T07. Put the one-click sample through T12 before expanding. |
| 4 · Hosted voice and languages | Nov 29 | Release the verified sample first. Probe V-01/V-02 with the actual hosted capture format. Then verify a synthetic recording and spoken correction, including error recovery. Add reviewed Hindi fixture release, then enable hosted Hindi only after checks. Record exact model, format, locale, limitations and T07–T10 outcomes. |
| 5 · Submission | Before confirmed cutoff | Aim to freeze at least two hours ahead if time permits. Retest fresh Compose and hosted links. Capture the judge walkthrough and assemble the evidence packet. Use the labeled sample if live validation fails. |
| 6 · Family explanation | First optional expansion | After P0 checks and user review, add the plain-language Hindi family artifact with exact-version approval and claim provenance. Verify FR-15/T13 for this artifact before enabling read-aloud. |
| 7 · Handover and education | Later | Add audience-specific authorization, then distinct handover and learning outputs. Verify FR-15–16 and T13–T14, including de-identification release checks. |
| 8 · Surgical memory | Later | Add searchable approved events, then cited case Q&A. Verify FR-17–18 and T15–T16 before enabling spoken questions. |
| 9 · Clarification and capture | Later | Add terminology ambiguity checks and validate intentional intraoperative recording before enabling it. Verify FR-19–20 and T17–T18. Gate TTS on T11. |

Timeboxes are planning assumptions. Use the earlier verified portal deadline if applicable. When time runs short, ship the tested keyless end-to-end sample before spending effort on live instability, optional speech or rendering polish. Preserve evidence, correction confirmation and approval gates.

## Build and release checklist

- Use an authored audio fixture with redistribution rights, a matching transcript and timing metadata, a second clip for one correction, and reviewed English/Hindi outputs. Ensure the Hindi fixture corresponds to the exact corrected canonical values. Use fixture origin labels throughout the UI and exports.
- Build contract-level tests around schema rejection, unknown citations, stale writes, duplicate submissions, model output handling and provider API limits. Put business rules under focused unit tests, and use real PostgreSQL for transactional invariants. Run frontend typecheck, lint and build plus browser smoke on fresh local and hosted environments.
- Exercise request/response behavior from the browser, including session expiry, clip playback, negative states and resuming after refresh. Confirm graceful handling of microphone denial, unsupported MIME, timed-out processing and unavailable translation.
- Hand off source, Compose, README, capability matrix, verification log, video and judge URLs. README includes exact startup instructions, test commands, mode visibility, runtime variable names, fixture steps and cleanup. Show commit SHA, browser, deployment and test results. Record open issues with impact and recovery. Obtain explicit authorization before any external submission or messaging.
- Lead the submission video with the two conflicting audio citations and the spoken correction. Then show approval and the available language versions. Use an uncut live segment if verified, and label fixture playback as precomputed. Include measured first-run outcomes if tested. Match the portal’s artifact and video requirements.

For each review gate, report which requirement IDs are met, what a reviewer can run or click, which checks passed, which assumptions remain, and what decision is required for the next module.
