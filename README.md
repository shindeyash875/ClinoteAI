# Clinote AI — Surgical Casebook & Voice Workspace

Clinote is an editorial, voice-first clinical casebook workspace designed for surgical operative notes and teaching procedures. Clinicians can capture operative dictation with authentic microphone audio, automatically synthesize structured clinical reports using Google Gemini, inspect grounded evidence links against raw transcripts, and export official, publication-grade PDFs.

![Clinote AI Workspace Banner](client/public/mark.svg)

---

## Key Capabilities

- **Editorial Casebook Design System:** Inspired by classical medical casebooks, featuring warm paper (`#F6F3EB`), deep indigo (`#38358E`), and high-contrast ink typography pairing *Instrument Serif*, *Instrument Sans*, and *IBM Plex Mono*.
- **Authentic Voice Capture:** Real microphone input drives a live Web Audio API (`AnalyserNode`) 18-bar frequency meter. Dictations are compressed to 32 kbps audio (max 29s) with honest processing feedback.
- **Two-Stage Gemini Synthesis:**
  1. High-fidelity audio transcription directly into raw text.
  2. Grounded structured extraction conforming to strict clinical JSON schemas (`procedure`, `observations`, `medications`, `complications`, `postoperativeInstructions`, `missingInformation`, `uncertainInformation`).
- **Verbatim Evidence Linking:** Clinical findings include clickable jump-to-source links (`Verify source ↗` and `Line N ↗`) that automatically highlight the grounded segment in the source transcript.
- **Executive PDF Export:** Generated on the server with PDFKit using vector branding, status badges (`OFFICIALLY APPROVED` vs. `DRAFT FOR REVIEW`), executive metadata cards, category pills, verbatim quotes, and attending surgeon attestation & signature lines.
- **Ergonomic Workflow:**
  - `Ctrl+S` / `Cmd+S` keyboard shortcuts to save drafts instantly.
  - One-click copy actions on every structured field.
  - Safe inline approval confirmation preventing accidental document locks.
  - Unsaved-changes protection and responsive desktop/tablet/mobile split view.

---

## Quick Start (Docker)

Ensure Docker Desktop is running, then launch the full stack with:

```sh
docker compose up --build -d
```

Open **http://localhost:3000** in your browser.

- The web application and Express API run together at `localhost:3000`.
- MongoDB automatically persists data in the `mongo_data` volume.
- Bundled sample cases work **completely offline** with no API keys required.

---

## Zero-Key Demo Mode

To explore Clinote without an API key:

1. On the home screen, select one of the pre-bundled teaching cases:
   - **Skin lesion excision** (includes sample audio dictation, raw transcript, and structured findings)
   - **Suture removal**
   - **Wound review**
   - **Drain removal**
2. Click **Open demo casebook** (or choose from the dropdown) to create an isolated, editable case.
3. Compare the dictation audio with the typeset findings, edit fields, and use `Ctrl+S` to save.
4. Click **Approve report** to confirm the sign-off and click **Download PDF** to inspect the finished document.

---

## Live Dictation Setup (Gemini API)

To enable live microphone transcription and AI structuring:

1. Create a `.env` file from the example:
   ```sh
   cp .env.example .env
   ```
2. Add your Google Gemini API key:
   ```env
   GEMINI_API_KEY=your_actual_gemini_api_key_here
   GEMINI_MODEL=gemini-2.5-flash
   ```
3. Restart your Docker container:
   ```sh
   docker compose up --build -d
   ```

### Recommended Dictation Workflow

When recording live operative dictations, speaking with explicit clinical structure guarantees clean segmentation:

```text
"Procedure: Laparoscopic appendectomy.
Observations: The appendix was retrocecal and acutely inflamed without perforation.
Medications: Administered Cefazolin two grams intravenously at induction.
Complications: Hemostasis was achieved. No intraoperative complications.
Postoperative instructions: Clear fluids for twenty-four hours, advance diet as tolerated."
```

*Note: Ambiguous phrasing (e.g. "I think the dose was maybe...") will be automatically flagged by Gemini under `Uncertain information` or `Missing information`.*

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend UI** | React 19, TypeScript, Vite 7, Tailwind CSS 3 |
| **Typography** | Instrument Serif, Instrument Sans, IBM Plex Mono |
| **Audio Processing** | Web Audio API (`AudioContext`, `AnalyserNode`), MediaRecorder |
| **Backend API** | Node.js 24, Express 5, TypeScript |
| **Database** | MongoDB 8 with official Node.js driver |
| **AI Synthesis** | Google Gemini API (server-side streaming & JSON schema validation) |
| **Document Export** | PDFKit with vector branding and multi-script font fallback |

---

## Local Development

Requirements: Node.js 24+ and a running MongoDB instance (`mongodb://127.0.0.1:27017/clinote`).

```sh
# Install dependencies
npm install

# Run type check
npm run typecheck

# Build frontend production bundle
npm run build

# Start production server
npm start
```

### Hot-Reload Development

Run the API and client concurrently in two terminal sessions:

```sh
# Terminal 1: Express API on port 3000
npm run dev:api

# Terminal 2: Vite Dev Server with proxy
npm run dev
```

---

## API Reference

All endpoints are hosted under `/api/*`:

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/config` | Check Gemini engine configuration, fields, and available samples |
| `GET` | `/api/cases` | List all cases sorted by creation date with status summary |
| `POST` | `/api/cases` | Create a new blank case or duplicate a teaching demo case |
| `GET` | `/api/cases/:id` | Retrieve case details, raw transcript, and structured reports |
| `GET` | `/api/cases/:id/audio` | Stream the decompressed original dictation audio |
| `POST` | `/api/cases/:id/notes/process` | Transcribe and structure multipart `audio`, or retry saved source |
| `PUT` | `/api/cases/:id/report` | Save a modified report draft with revision checking |
| `POST` | `/api/cases/:id/approve` | Clinically approve and lock a case report |
| `GET` | `/api/cases/:id/report.pdf` | Generate and download the signed executive PDF |

---

## Testing & Verification

```sh
# Run offline test suite (9 integration tests with mock Gemini & file storage)
npm run test:offline

# Run live Gemini validation (requires internet and valid GEMINI_API_KEY)
npm run test:live

# Full workflow tests (requires local running MongoDB)
npm test
```

---

## Security & Clinical Notice

Clinote is an educational prototype designed for fictional, simulated, or de-identified surgical teaching notes. It does not provide patient authentication, HIPAA audit vaults, or at-rest database encryption. Do not upload Protected Health Information (PHI).
