# CliNote AI decisions

## ADR-001 · Keep the existing prototype while building the new foundation

**Context** — The project folder already contains a working prototype, launcher and local SQLite case data.

**Decision** — Keep the React/FastAPI/PostgreSQL implementation and its specifications in the foundation subfolder. Use separate runtime storage and leave the existing launcher operational.

**Consequences** — Both implementations can be tested independently. Existing cases are not imported. Any future case migration requires an explicit plan.

**Alternatives considered** — Replace the root application in place, which would interrupt the existing demo and increase migration risk before the replacement is verified.
## ADR-002 · Make the project root the active implementation

**Context** — The project owner wants development directly in D:\ClinoteAI.

**Decision** — Promote the scaffold, active documentation and default Compose file to the root. Keep the original launcher and database in place, and retain its Compose configuration as compose.legacy.yaml.

**Consequences** — Run the new stack from the root. The old prototype uses its launcher or the explicit legacy Compose file. The foundation subfolder is a snapshot.

**Alternatives considered** — Continue in the nested foundation folder. This would preserve the initial layout but conflict with the requested working location.

## ADR-003 · Versioned audio fixtures for evidence review

**Context** — The local judge path must demonstrate traceable evidence without credentials or paid provider calls.

**Decision** — Use an immutable fictional audio file and an aligned segment manifest per fixture version. Persist fixture selection and a case-scoped recording ID, and serve WAV ranges through the authenticated case endpoint.

**Consequences** — Citation times are repeatable, storage is shared across fictional cases, and audio remains behind the case access checks. Live capture will need separate recording and transcript persistence.

**Alternatives considered** — Browser-only speech synthesis would vary by device and supply no stable audio seek times. Live speech recognition would require credentials and would make the sample path sensitive to provider availability.

## ADR-004 · Keep proposals separate from confirmed revisions

**Context** — A voice recognizer or a reviewer can propose a different side while the original draft remains under review.

**Decision** — Store the proposal separately and apply it under a case lock only on confirmation. Derive the fictional review from the immutable fixture and confirmed corrections. Require attestation of the exact current revision before approval.

**Consequences** — Preview and cancellation leave the draft unchanged, and stale actions cannot replace a newer revision. The keyless workflow currently supports one field. Live drafts will require general revision storage before the same review guarantees can apply more broadly.

**Alternatives considered** — Edit the case directly at preview time. This reduces data structures but mixes unconfirmed input and the clinical draft.

## ADR-005 · Bind printable reports to an approved source

**Context** — The sample needs a printable English report and separately reviewed Hindi. A translation for one fictional note can become inaccurate if reused with different source values.

**Decision** — Persist report content by case, approved revision and locale. Release English at note approval. Generate the Hindi fixture only for an exact match and release it after a separate attestation. Escape report values during HTML export.

**Consequences** — The report remains tied to its source and draft exports are blocked. A changed sample has English but may not have Hindi. The artifact is printable HTML and uses the browser for PDF saving.

**Alternatives considered** — Translate on export or publish both versions at approval. Either would bypass review of the actual Hindi wording.

## ADR-006 · Restrict live processing to the local prototype

**Context** — The keyless sample is already reproducible. Live audio needs private credentials and real provider verification.

**Decision** — Accept bounded mono PCM WAV from the local frontend. Keep Sarvam and Gemini calls server-side. Require explicit opt-in and localhost origin, store audio and validated evidence under case ownership, and apply short deadlines and a per-session attempt limit.

**Consequences** — The local workflow can be tested before hosting. Provider access, locale behavior, public abuse protection, and session data cleanup still need verification before public deployment. Missing or conflicting results remain blocked for review.

**Alternatives considered** — Send audio directly from the browser to providers, which would expose credentials. Use streaming, which would introduce additional synchronization and retry work for the short prototype.

## ADR-007 · Give the family explanation its own release

**Context** — A family needs understandable wording, and the reviewed operative translation has a different audience.

**Decision** — Store separate report artifacts by case, source revision, language and artifact type. Use exact-matching fictional source values for the Hindi family draft. Keep its source field references visible in review and require an independent attestation before export.

**Consequences** — The clinical Hindi report and family explanation can coexist without either approval releasing the other. The sample wording only fits the matching case, and read-aloud and broader translation remain pending.

**Alternatives considered** — Reuse the translated operative report. That would retain specialist language and make the publication action ambiguous.

## ADR-008 · Restrict education exports to authored fictional content

**Context** — Learning notes require reliable identifier removal, and raw dictation text can contain unexpected identifiers.

**Decision** — Use educational copy written for the exact reviewed fictional fixture. Enforce a second, recorded identifier review, and strip audio links, source references and case metadata from the educational export.

**Consequences** — The judge can exercise an independent educational release without relying on an automated redaction promise. Education from arbitrary live cases and separate assignable reader roles need their own verification before release.

**Alternatives considered** — Copy clinician quotes into learning notes and rely on a redaction pattern. That could expose identifiers that the pattern did not recognize.

## ADR-009 · Derive case memory from approved fields

**Context** — Free-form generated answers could introduce observations absent from the note.

**Decision** — Retrieve supported fields from the requested approved revision and cite original transcript segments or confirmed corrections. Keep unstated event times unknown and show recording offsets separately.

**Consequences** — Results are repeatable and scope-limited. The prototype supports recognized documentation topics and returns an undocumented result for unsupported questions.

**Alternatives considered** — Generative Q&A over full transcripts, which would require stronger semantic verification and make conflicting statements easier to misinterpret.

## ADR-010 · Grant view access to one released report

**Context** — Audience readers need their approved artifact without the clinician workspace.

**Decision** — Use a short-lived, hashed, revocable link token for one released audience report. Render only its audience label and approved text. Rotating the link invalidates the previous token.

**Consequences** — A different browser can view the report without seeing case media. Anyone holding the token can read the one report until expiration. This is an evaluation feature and does not verify clinical identity.

**Alternatives considered** — Share the entire case or invent patient accounts for the prototype. Either would expose more data or introduce an unvalidated identity workflow.

## ADR-011 · Gate hosted provider spending

**Context** — A public keyless demo must be usable even when paid provider quotas are exhausted.

**Decision** — Require an explicit HTTPS configuration, a high-entropy evaluator code and a shared PostgreSQL hourly cap before exposing paid operations. Run provider work outside transactions. Keep the keyless case available.

**Consequences** — Hosted deployments require account setup and ingress verification. The demo can be tested and rehearsed without provider calls.

**Alternatives considered** — Enable anonymous paid calls whenever keys exist, which would make usage and availability difficult to control.

## ADR-012 · Separate the judge workspace from the earlier test database

**Context** — The initial demo used a temporary loopback database. The owner wants a dedicated ClinoteAI database and project-local runtime.

**Decision** — Provision a new database and login on the installed PostgreSQL service. Prompt once for the existing administrator credential and generate a separate app login. Store database and vendor credentials in ignored local files with separate responsibilities.

**Consequences** — The app runs from this project folder without dependencies on the other workspace. Setup needs the owner's existing PostgreSQL administrator password once before migrations can run.

**Alternatives considered** — Reuse the temporary trust-authenticated instance, which would retain the cross-project dependency. Initialize a second PostgreSQL instance, which Windows Application Control blocked during testing.

## ADR-013 · Use a model verified on the actual account

**Context** — The available-model list did not guarantee that generation was enabled for every listed model.

**Decision** — Configure Gemini 3.1 Flash-Lite after a structured-output probe succeeded, use JSON Schema for drafting and translation, and allow a bounded longer Gemini response window.

**Consequences** — Live draft and Hindi output were verified with the owner’s account and fictional inputs. A later model or account change needs the same live check.

**Alternatives considered** — Keep the legacy model that returned 404 or use a newer Flash model that exceeded the response limit during testing.

## ADR-014 · Use aligned phrase windows for live evidence

**Context** — Short recordings could come back as one provider segment, causing two disputed quotes to play the same material.

**Decision** — Request word times and group verified transcript words into phrase windows at sentence endings or pauses. Use word timings only when all timestamps and text align. Preserve the existing transcript-only fallback.

**Consequences** — Evidence links can play distinct statements on a short live clip. Unreliable alignment stays visibly untimed. The database format and older drafts remain compatible.

**Alternatives considered** — Divide the clip evenly or treat text position as audio time. Either would attach invented times to evidence.

## ADR · Preserve approved wording in exports and read-aloud

**Context** — The V1 print preview assembled HTML from case data. Browser-side substitutions could change the meaning of already approved report text.

**Decision** — Escape case-derived text in the print window and gate local exports on approved revisions. In family and shared views, use the stored report locale and approved text for display and speech. Prefer a matching on-device voice and keep the existing server audio path for approved Hindi family reports.

**Consequences** — Unsupported translations remain unavailable until they have their own review and release workflow. The appearance and placement of application controls are retained.

**Alternatives considered** — Translate shared content in the browser or choose a fallback voice from another language. Either could misrepresent what was approved.

## ADR · Review each family language independently

**Context** — A family may prefer Marathi or Tamil even when the case was dictated in another language.

**Decision** — Generate family drafts in Hindi, Marathi, and Tamil from the same approved case revision. Store each locale as its own report, retain the source field references, and require a separate approval for each locale. Supply the stored approved wording and locale to read-aloud.

**Consequences** — Reviewers can release one language while another is still a draft. The existing database schema supports this. Marathi and Hindi share the Devanagari script, so a script check alone cannot verify the language or wording.

**Alternatives considered** — Translating an already released explanation on demand would bypass review of the requested language.
