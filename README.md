# CliNote AI

**Voice-first operative documentation with evidence you can replay.**

Record a fictional surgical dictation, review the source audio behind each draft field, resolve discrepancies, and approve the exact revision before releasing a report. CliNote AI is a working evaluation prototype with a keyless guided sample and a live Sarvam/Gemini workflow.

## What you can demonstrate

| Workflow | What the app does |
| --- | --- |
| Capture | Record from the microphone or upload a mono PCM WAV. Review the audio before sending, or choose **Stop and draft**. |
| Transcribe with Sarvam | Convert the submitted audio into a searchable transcript with playback offsets where available. |
| Draft with Gemini | Read the transcript, extract operative fields, and capture additional observations such as equipment or measurements. The app checks each proposed quote against the transcript before showing it as evidence. |
| Draft reports with Gemini | Use an approved live note to draft a Hindi operative report or a plain-language family explanation in Hindi, Marathi, or Tamil. Each language version needs its own clinician review before release. |
| Evidence review | Search the transcript, play verified offsets, clarify laterality by voice or keyboard, and leave absent information undocumented. |
| Approve and export | Approve a specific revision. Open its printable report and save it as PDF, or download a PNG. |
| Share | Prepare a care-team handover, intern learning notes, or a plain-language family explanation in the selected language. Approve each output before sharing it. |
| Case memory | Ask a supported question about the approved case and inspect the cited evidence or correction. |

Speech input and released report languages are separate. Live cases support family explanations and Sarvam read-aloud in **Hindi, Marathi, and Tamil**. The keyless sample includes Hindi family output. Shared views show the approved wording and read it aloud only with a matching on-device voice when available. Voice correction currently covers laterality. Use fictional data throughout the evaluation.

## Run locally on Windows

**Prerequisites:** Python, Node.js with npm, and a running local PostgreSQL service with `psql` on PATH.

Get the application branch:

```sh
git clone --branch v1 https://github.com/shindeyash875/ClinoteAI.git
cd ClinoteAI
```

Install the dependencies in PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm --prefix frontend ci
```

Provision the dedicated database once:

```powershell
powershell -NoProfile -ExecutionPolicy RemoteSigned -File .\Setup-CliNoteDatabase.ps1
```

Enter your existing PostgreSQL administrator password only at the local prompt. The script creates the `clinote_ai` database and a separate app login. It stores the generated app connection in the ignored `.env.database` file.

### Guided sample

```powershell
powershell -NoProfile -ExecutionPolicy RemoteSigned -File .\Start-CliNoteDemo.ps1
```

Open [localhost:8082](http://localhost:8082) and choose **Try the sample case**. This works without Gemini or Sarvam credentials.

### Live recording and drafting

Copy `.env.example` to a private `.env`. Set `SARVAM_API_KEY`, `GEMINI_API_KEY`, and `GEMINI_MODEL` to a structured-output model enabled for your account. Gemini 3.1 Flash-Lite was verified during development. Keep both settings files out of Git.

```powershell
.\Start-CliNoteAI.cmd
```

Open [localhost:8082](http://localhost:8082), select **Start live capture**, and allow microphone access in your browser. The guided case is available under **Presentation fallback** when live mode is on. Live processing sends the submitted audio to Sarvam and the transcript to Gemini. If a provider times out, the app can reopen the saved audio and retry.

## Judge walkthrough

1. Open the laterality flag and play the two source clips at their different offsets.
2. Preview the spoken correction, confirm it, and approve the updated note.
3. Open the English report, then choose a family language for the live case. Generate and separately approve that explanation, then try read-aloud. In the keyless sample, use the included Hindi explanation.
4. Ask **Which side was documented?** and inspect the cited answer. Ask about an absent follow-up plan to show the undocumented result.

## Architecture and verification

React, TypeScript, and Tailwind serve the review workspace through a same-origin API. FastAPI uses SQLAlchemy and PostgreSQL for cases, private audio, revisions, and releases. Alembic applies schema migrations on startup. Provider keys stay on the backend.

```powershell
# From the project root
npm --prefix frontend run build

# Backend tests
.\.venv\Scripts\python.exe -m pip install httpx
cd backend
..\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

| Documentation | Contents |
| --- | --- |
| [Product requirements](documentation/PRD.md) | Product scope, audience workflows, and acceptance criteria |
| [Software requirements](documentation/SRS.md) | Architecture, security, API contracts, and test plan |
| [Architecture decisions](DECISIONS.md) | Design decisions and trade-offs |

The repo includes Docker and Render configuration. This handoff is verified for the local workflow. A hosted deployment and use with actual patients require separate verification and clinical, privacy, and security approval.