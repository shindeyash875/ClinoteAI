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
