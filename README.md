# Clinote

Clinote is a local voice-first workspace for surgical teaching notes. Record or upload a short dictation, compare the source with a structured draft, edit it, and download a PDF of the reviewed report. Use fictional or de-identified cases. This prototype has no authentication or application-level storage encryption.

## Run with Docker

From the repository root, with Docker Desktop running:

```sh
docker compose up --build
```

Open **http://localhost:3000**. Compose builds the Vite frontend, starts MongoDB, and serves the app and API from Express. MongoDB stores cases in the `mongo_data` volume. Only the app port is published to localhost. The first build requires internet access to download packages, images and fonts.

### Try a case without keys

1. Under **Sample cases**, choose skin lesion excision, suture removal, wound review, or drain removal. Select **Open demo case** to create your own editable copy with its matching recording, transcript and structured draft.
2. Play the dictation and compare it with each field. Edit list fields one item per line. **Save draft** keeps the original generation alongside the edited version.
3. Check missing and uncertain details, then choose **Approve report** to lock the reviewed version. **Download PDF** exports the latest saved report with the case ID, review status, all fields and raw transcript.
4. Use **Case overview** to reopen a case or filter the list by status.

The demo works without an environment file and makes no AI requests.

## Technology stack

| Component | Implementation |
| --- | --- |
| Browser interface | React and TypeScript, built by Vite and styled with Tailwind CSS |
| API and static serving | Node.js 24 and Express with TypeScript |
| Case storage | MongoDB with the official Node.js driver |
| Transcription | Google Gemini audio transcription, called by the backend |
| Structured draft | Google Gemini with JSON schema and server-side validation |
| Report export | PDFKit on the server, with embedded fonts |

## Local development

Use Node.js 24 and a running MongoDB instance. The native default is `mongodb://127.0.0.1:27017/clinote`. To build and serve the full app:

```sh
npm install
npm run build
npm start
```

Open **http://localhost:3000**. For hot reload, run `npm run dev:api` and `npm run dev` in separate terminals. Open the local URL that Vite prints. Its development proxy forwards API requests to port 3000.

## Live dictation

Copy `.env.example` to `.env`, set `GEMINI_API_KEY` privately, then restart Node or run `docker compose up -d`. Both steps use the same key. Set `GEMINI_MODEL` to select a model that supports audio input and structured JSON output. Leave `DATABASE_URL` blank to use the default database for your launch method. A custom MongoDB URI should include the database name.

Create a **New surgical case**. Record on localhost or HTTPS with microphone access, or upload an audio file under 10 MB and under 30 seconds. The recorder requests compressed audio at 32 kbps and stops at 29 seconds. Choose **Transcribe & generate draft**. Google receives the audio for transcription, then the saved transcript in a separate request for the structured draft. The API key stays on the server.

The API saves the recording before transcription and the raw transcript before draft generation. It also saves each received Gemini response, including HTTP error details, before parsing or validating it. Expand **Transcription API response** or **Report API response** on the case page to inspect the saved result. Failures can be retried from the stored recording or transcript after a reload. MongoDB retains compressed audio, the original structured response, and the reviewed version. Revision checks prevent a stale editor from overwriting a newer save. Clinical phrases in generated fields must occur in the raw transcript. The clinician reviews context, accuracy and omissions before approval.

## Model access errors

The default model is `gemini-3.5-flash-lite`. If Google returns HTTP 404, check model access in the Google AI Studio project associated with your key. Set `GEMINI_MODEL` to an available model that accepts audio and structured output. Restart native Node or run `docker compose up --build -d` to apply code and configuration changes, then choose **Retry saved recording**. Model metadata listings can include models your project cannot use for generation.

## Existing prototype cases

New installations can skip this step. To import a previous local SQLite database after MongoDB is available, run:

```sh
npm run migrate:sqlite -- data/clinote.sqlite
```

For an earlier Compose installation using the same project name, the previous `case_data` volume is mounted read-only. Run `docker compose exec clinote npm run migrate:sqlite -- /app/data/clinote.sqlite`. The importer preserves case IDs, audio, revisions, transcripts, approvals and both reports. Repeating it skips previously imported cases.

## API and checks

| Endpoint | Purpose |
| --- | --- |
| GET /api/config | Service availability and field labels |
| GET or POST /api/cases | List cases or create one |
| GET /api/cases/:id | Read a case and its reports |
| POST /api/cases/:id/notes/process | Upload multipart field `audio`, or retry the saved source with an empty POST |
| GET /api/cases/:id/audio | Play the decompressed recording |
| PUT /api/cases/:id/report | Save a reviewed draft using its current revision |
| POST /api/cases/:id/approve | Save and lock a reviewed report |
| GET /api/cases/:id/report.pdf | Download the saved report as a PDF |

Run `npm run build` for strict TypeScript checks and the production frontend build. After building, run `npm test` with local MongoDB running. The workflow tests create and remove dedicated test databases, simulate both Gemini requests and check persistence, retries, approvals and PDF download. Set `TEST_DATABASE_URL` in the shell to use a different test MongoDB host. Run `docker compose config --quiet` to validate the Compose file.

For an offline API check after building, run `npm run test:offline`. It exercises the same Express endpoints with simulated Gemini replies and a temporary file store. To check Google separately, run `npm run test:live` with a configured Gemini key and internet access. It submits the bundled fictional skin lesion recording and checks the procedure in both the returned transcript and draft.

PDFs include Latin and Devanagari fonts. The Docker image also includes Noto fonts for other supported Indic scripts. For native runs, set `PDF_FONT_PATH` to a compatible local font if the exporter requests one.
