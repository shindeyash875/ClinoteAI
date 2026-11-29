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
