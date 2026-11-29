# CliNote AI

CliNote AI turns deliberately recorded fictional surgical observations into evidence-linked documentation. Review the original clips, confirm corrections, approve a revision, and prepare separate outputs for the surgeon, care team, family, and intern. This prototype is for fictional demonstrations.

## Start CliNote AI on Windows

Run these commands in PowerShell from this project folder.

1. Run .\Setup-CliNoteDatabase.ps1 once. Enter the password for your existing PostgreSQL administrator when prompted. The script creates clinote_ai on your local service and generates a separate, limited app login. The app password stays in the ignored .env.database file.
2. Run .\Start-CliNoteDemo.ps1 for the keyless sample, then open [localhost:8082](http://localhost:8082). The app applies migrations automatically.
3. For live voice, fill GEMINI_API_KEY, GEMINI_MODEL, and SARVAM_API_KEY in the ignored .env, then run .\Start-CliNoteAI.cmd. The sample remains available.

If you clone the project onto another machine, first install the dependencies:

    python -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
    npm --prefix frontend ci

## Judge walkthrough

1. Choose **Try the sample case**. Play the left and right evidence from the recording.
2. Choose **Try sample voice correction**, review the suggested right-side value, enter a reason, and confirm. The original evidence stays available.
3. Approve the current note. Open its printable English report.
4. Review and separately release the Hindi operative report, care-team handover, Hindi family explanation, and intern learning notes. Learning notes also require an identifier review. A released audience report can get its own expiring, revocable view link.
5. In **Approved case memory**, search for “arthroscopy” and ask “Which side was documented?” Check the correction citation. Ask “What is the follow-up plan?” to see the undocumented result.
6. Choose **Amend this note** to open a new draft revision. Reopen an earlier approved revision and confirm its reports stayed intact.

The keyless Hindi outputs use the matching right-side fictional source. Family read-aloud uses a local Hindi browser voice if installed, or Sarvam when live mode is enabled. Printable text works independently.

## What live mode does

Choose **Record a fictional case** to capture deliberate microphone audio or upload a mono PCM WAV. Sarvam transcribes it and Gemini drafts from the transcript. Review the original evidence, speak or type a correction, and explicitly approve. For a strong first run, use an invented dictation containing a procedure, a side, a finding, and an explicit complications statement. Use fictional data only.

## Verification and deployment

Run the backend suite with `python -m unittest discover -s tests -v` from backend after installing requirements and httpx. Run `npm run build` from frontend.

[Project progress](PROGRESS.md) · [Combined specification](documentation/COMBINED_SPEC.md) · [Hosted evaluation setup](HOSTING.md)

Docker and hosted deployment are separate verification targets. The Docker configuration remains available with `docker compose up --build`.