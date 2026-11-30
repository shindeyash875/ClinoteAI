"""Exercise the case API without external services."""

import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

os.environ.setdefault("DATABASE_URL", "sqlite://")

from main import ORIGIN, app, db_session
from models import Base


class FoundationTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        Base.metadata.create_all(self.engine)

        def test_session():
            with Session(self.engine) as db:
                yield db

        app.dependency_overrides[db_session] = test_session
        self.client = TestClient(app, headers={"Origin": ORIGIN})
        self.other = TestClient(app, headers={"Origin": ORIGIN})
        self.addCleanup(self.engine.dispose)
        self.addCleanup(app.dependency_overrides.clear)
        self.addCleanup(self.client.close)
        self.addCleanup(self.other.close)

    def start_session(self, client=None):
        result = (client or self.client).post("/api/v1/session", json={"acknowledged": True})
        self.assertEqual(result.status_code, 201)
        self.assertIn("HttpOnly", result.headers["set-cookie"])

    def create(self, key="key", title="Example"):
        return self.client.post("/api/v1/cases", json={"kind": "sample", "title": title}, headers={"Idempotency-Key": key})

    def test_session_and_origin_gate(self):
        self.assertEqual(self.client.get("/api/v1/cases").status_code, 401)
        response = self.client.post("/api/v1/session", json={"acknowledged": True}, headers={"Origin": "https://other.invalid"})
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["error"]["code"], "ORIGIN_MISMATCH")
        self.assertEqual(self.client.post("/api/v1/session", json={"acknowledged": False}).status_code, 422)

    def test_idempotent_creation_and_changed_payload(self):
        self.start_session()
        original = self.create()
        self.assertEqual(original.status_code, 201)
        self.assertEqual(self.create().json()["id"], original.json()["id"])
        self.assertEqual(self.create(title="Different").status_code, 409)
        self.assertEqual(len(self.client.get("/api/v1/cases").json()["items"]), 1)

    def test_private_reads_and_idempotent_deletion(self):
        self.start_session()
        self.start_session(self.other)
        case = self.create().json()
        path = f"/api/v1/cases/{case['id']}"
        self.assertEqual(self.other.get(path).status_code, 404)
        self.assertEqual(self.other.get("/api/v1/cases").json()["items"], [])
        self.assertEqual(self.other.delete(path).status_code, 204)
        self.assertEqual(self.client.get(path).status_code, 200)
        self.assertEqual(self.client.delete(path).status_code, 204)
        self.assertEqual(self.client.delete(path).status_code, 204)
        self.assertEqual(self.client.get(path).status_code, 404)

    def test_pagination_and_live_disabled(self):
        self.start_session()
        self.create("one")
        self.create("two")
        first = self.client.get("/api/v1/cases?limit=1").json()
        second = self.client.get("/api/v1/cases", params={"limit": 1, "cursor": first["nextCursor"]}).json()
        self.assertNotEqual(first["items"][0]["id"], second["items"][0]["id"])
        self.assertIsNone(second["nextCursor"])
        live = self.client.post("/api/v1/cases", json={"kind": "live"}, headers={"Idempotency-Key": "live"})
        self.assertEqual(live.status_code, 503)
        self.assertFalse(self.client.get("/api/v1/capabilities").json()["liveAvailable"])

    def test_sample_review_is_stable_and_audio_is_private(self):
        self.start_session()
        self.start_session(self.other)
        case = self.create().json()
        root = f"/api/v1/cases/{case['id']}"
        self.assertEqual(self.client.get(f"{root}/review").status_code, 409)
        def replay():
            return self.client.post(
                f"{root}/dictation", json={"fixtureId": "laterality-v1"},
                headers={"Idempotency-Key": "dictation"},
            )
        response = replay()
        self.assertEqual(response.status_code, 200)
        review = response.json()
        self.assertEqual(review, replay().json())
        self.assertEqual(review, self.client.get(f"{root}/review").json())
        self.assertEqual(review["case"]["state"], "review")
        flag = review["flags"][0]
        self.assertEqual(flag["code"], "CONFLICTING_STATEMENTS")
        segments = {segment["id"]: segment for segment in review["segments"]}
        left, right = (segments[segment_id] for segment_id in flag["segmentIds"])
        self.assertLess(left["endMs"], right["startMs"])
        for field in review["fields"]:
            for citation in field["citations"]:
                segment = segments[citation["segmentId"]]
                self.assertEqual(segment["text"][citation["startChar"]:citation["endChar"]], citation["quote"])
        path = f"{root}/audio/{review['recordingId']}"
        self.assertEqual(self.other.get(path).status_code, 404)
        audio = self.client.get(path, headers={"Range": "bytes=0-11"})
        self.assertEqual(audio.status_code, 206)
        self.assertEqual(audio.content[:4], b"RIFF")
        self.assertEqual(audio.content[8:], b"WAVE")
        self.assertEqual(self.client.get(path, headers={"Range": "bytes=99999999-"}).status_code, 416)

    def test_correction_preview_cancel_confirm_and_approval(self):
        self.start_session()
        self.start_session(self.other)
        root = f"/api/v1/cases/{self.create().json()['id']}"
        self.client.post(f"{root}/dictation", json={"fixtureId": "laterality-v1"}, headers={"Idempotency-Key": "dictation"})
        blocked = self.client.post(f"{root}/approve", json={"revision": 1, "attested": True, "acknowledgeUndocumented": True})
        self.assertEqual(blocked.json()["error"]["code"], "UNRESOLVED_FLAGS")
        payload = {"revision": 1, "fieldKey": "laterality", "fixtureId": "laterality-correction-v1"}
        cancelled = self.client.post(f"{root}/corrections", json=payload, headers={"Idempotency-Key": "cancelled"})
        self.assertEqual(cancelled.status_code, 201)
        self.assertEqual(self.client.post(f"{root}/corrections/{cancelled.json()['id']}/cancel").json()["status"], "cancelled")
        preview = self.client.post(f"{root}/corrections", json=payload, headers={"Idempotency-Key": "voice"}).json()
        self.assertEqual(preview["replacement"], "right")
        self.assertTrue(self.client.get(f"{root}/review").json()["flags"])
        proposal = f"{root}/corrections/{preview['id']}"
        self.assertEqual(self.other.get(f"{proposal}/audio").status_code, 404)
        self.assertEqual(self.client.get(f"{proposal}/audio").status_code, 200)
        confirmation = {"revision": 1, "replacement": "right", "reason": "Verified the intended side"}
        corrected = self.client.post(f"{proposal}/confirm", json=confirmation).json()
        self.assertEqual(corrected["revision"], 2)
        self.assertEqual(corrected["flags"], [])
        self.assertEqual(corrected["correctionHistory"][0]["after"], "right")
        self.assertEqual(self.client.post(f"{proposal}/confirm", json=confirmation).json(), corrected)
        self.assertTrue(self.client.get(f"{root}/review?revision=1").json()["flags"])
        self.assertEqual(self.client.post(f"{root}/approve", json={"revision": 1, "attested": True}).status_code, 409)
        approved = self.client.post(f"{root}/approve", json={"revision": 2, "attested": True})
        self.assertEqual(approved.json()["status"], "approved")
        self.assertEqual(self.client.post(f"{root}/corrections", json={**payload, "revision": 2}, headers={"Idempotency-Key": "locked"}).status_code, 409)

    def approved_case(self, side):
        case = self.create(key=side).json()
        root = f"/api/v1/cases/{case['id']}"
        self.client.post(f"{root}/dictation", json={"fixtureId": "laterality-v1"}, headers={"Idempotency-Key": "dictation"})
        self.assertEqual(self.client.get(f"{root}/reports?revision=1").status_code, 409)
        proposal = self.client.post(
            f"{root}/corrections", json={"revision": 1, "fieldKey": "laterality", "text": side},
            headers={"Idempotency-Key": "typed"},
        ).json()
        self.client.post(f"{root}/corrections/{proposal['id']}/confirm", json={
            "revision": 1, "replacement": side, "reason": "Reviewed the fictional recording",
        })
        self.assertEqual(self.client.post(f"{root}/approve", json={"revision": 2, "attested": True}).status_code, 200)
        return root

    def test_report_release_and_private_export(self):
        self.start_session()
        self.start_session(self.other)
        root = self.approved_case("right")
        items = self.client.get(f"{root}/reports?revision=2").json()["items"]
        english = items[0]
        self.assertEqual((english["locale"], english["status"]), ("en-IN", "released"))
        self.assertIn("Operative report", self.client.get(f"{root}/reports/{english['id']}/export").text)
        hindi = self.client.post(f"{root}/reports", json={"revision": 2, "locale": "hi-IN"}).json()
        self.assertEqual(hindi["status"], "draft")
        path = f"{root}/reports/{hindi['id']}"
        self.assertEqual(self.client.get(f"{path}/export").status_code, 409)
        self.assertEqual(self.client.post(f"{path}/approve", json={"revision": 1, "version": 1, "attested": True}).status_code, 409)
        self.assertEqual(self.client.post(f"{path}/approve", json={"revision": 2, "version": 2, "attested": True}).status_code, 409)
        released = self.client.post(f"{path}/approve", json={"revision": 2, "version": 1, "attested": True})
        self.assertEqual(released.json()["status"], "released")
        self.assertIn("दायाँ", self.client.get(f"{path}/export").text)
        self.assertEqual(self.other.get(f"{path}/export").status_code, 404)

    def test_translation_is_unavailable_for_nonmatching_source(self):
        self.start_session()
        root = self.approved_case("left")
        response = self.client.post(f"{root}/reports", json={"revision": 2, "locale": "hi-IN"})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["error"]["code"], "FIXTURE_TRANSLATION_UNAVAILABLE")

    def test_family_release_is_independent_and_preserves_source(self):
        self.start_session()
        self.start_session(self.other)
        root = self.approved_case("right")
        hindi = self.client.post(f"{root}/reports", json={"revision": 2, "locale": "hi-IN"}).json()
        family_input = {"revision": 2, "locale": "hi-IN", "artifactType": "family"}
        family = self.client.post(f"{root}/reports", json=family_input).json()
        self.assertEqual(family["artifactType"], "family")
        self.assertEqual(family["sourceRevision"], 2)
        self.assertNotEqual(family["id"], hindi["id"])
        self.assertEqual(self.client.post(f"{root}/reports", json=family_input).json(), family)
        self.assertEqual(family["sections"][0]["sourceFieldKeys"], ["procedure", "laterality"])
        path = f"{root}/reports/{family['id']}"
        self.assertEqual(self.client.get(f"{path}/export").status_code, 409)
        attestation = {"revision": 2, "version": 1, "attested": True}
        self.assertEqual(self.other.post(f"{path}/approve", json=attestation).status_code, 404)
        self.assertEqual(self.client.post(f"{path}/approve", json=attestation).json()["status"], "released")
        exported = self.client.get(f"{path}/export")
        self.assertEqual(exported.status_code, 200)
        self.assertIn("परिवार के लिए सरल जानकारी", exported.text)
        self.assertIn("दर्ज नहीं है", exported.text)
        self.assertNotIn("sourceFieldKeys", exported.text)
        self.assertEqual(self.client.get(f"{root}/reports/{hindi['id']}/export").status_code, 409)

    def test_family_explanation_rejects_changed_fixture(self):
        self.start_session()
        root = self.approved_case("left")
        response = self.client.post(f"{root}/reports", json={"revision": 2, "locale": "hi-IN", "artifactType": "family"})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["error"]["code"], "FIXTURE_TRANSLATION_UNAVAILABLE")

    def test_handover_and_learning_require_separate_release(self):
        self.start_session()
        self.start_session(self.other)
        root = self.approved_case("right")
        handover = self.client.post(f"{root}/reports", json={"revision": 2, "locale": "en-IN", "artifactType": "handover"}).json()
        learning = self.client.post(f"{root}/reports", json={"revision": 2, "locale": "en-IN", "artifactType": "learning"}).json()
        self.assertEqual(handover["status"], "draft")
        self.assertEqual(learning["status"], "draft")
        self.assertEqual(next(row["value"] for row in handover["sections"] if row["key"] == "handover_postoperative_plan"), "Not documented")
        path = f"{root}/reports/{learning['id']}"
        attestation = {"revision": 2, "version": 1, "attested": True}
        self.assertEqual(self.client.get(f"{path}/export").status_code, 409)
        blocked = self.client.post(f"{path}/approve", json=attestation)
        self.assertEqual(blocked.status_code, 409)
        self.assertEqual(blocked.json()["error"]["code"], "DEIDENTIFICATION_REVIEW_REQUIRED")
        self.assertEqual(self.other.post(f"{path}/approve", json={**attestation, "deidentified": True}).status_code, 404)
        release = self.client.post(f"{path}/approve", json={**attestation, "deidentified": True})
        self.assertEqual(release.json()["status"], "released")
        self.assertIsNotNone(release.json()["deidentifiedAt"])
        export = self.client.get(f"{path}/export")
        self.assertEqual(export.status_code, 200)
        self.assertIn("Intern learning notes", export.text)
        for identifier in ("Source revision", "SourceFieldKeys", "/audio", root.split("/")[-1]):
            self.assertNotIn(identifier, export.text)
        handover_path = f"{root}/reports/{handover['id']}"
        self.assertEqual(self.client.get(f"{handover_path}/export").status_code, 409)
        self.assertEqual(self.client.post(f"{handover_path}/approve", json=attestation).status_code, 200)
        self.assertIn("Care-team handover", self.client.get(f"{handover_path}/export").text)

    def test_learning_never_copies_unrecognized_source_text(self):
        from reports import HINDI_VALUES, sections_for

        fields = [{"key": key, "value": value} for key, (value, _) in HINDI_VALUES.items()]
        self.assertIsNotNone(sections_for(fields, "en-IN", "learning"))
        next(field for field in fields if field["key"] == "findings")["value"] = "Fictional name and record ID 12345"
        self.assertIsNone(sections_for(fields, "en-IN", "learning"))

    def test_approved_case_search_and_cited_answers(self):
        self.start_session()
        self.start_session(self.other)
        root = self.approved_case("right")
        self.assertEqual(self.other.get(f"{root}/timeline?revision=2").status_code, 404)
        self.assertEqual(self.client.get(f"{root}/timeline?revision=1").status_code, 409)
        evidence = self.client.get(f"{root}/timeline?revision=2&q=arthroscopy").json()["items"]
        self.assertEqual([item["key"] for item in evidence], ["procedure"])
        self.assertIsNone(evidence[0]["eventTime"])
        self.assertIsNotNone(evidence[0]["citations"][0]["startMs"])
        answer = self.client.post(f"{root}/questions", json={"revision": 2, "question": "Which side was documented?"}).json()
        self.assertEqual(answer["answer"], "Side: right")
        self.assertEqual(answer["citations"][0]["kind"], "clinician")
        self.assertNotIn("left", answer["answer"])
        for question in ("What is the follow-up plan?", "What dosage should the patient receive?"):
            answer = self.client.post(f"{root}/questions", json={"revision": 2, "question": question}).json()
            self.assertEqual((answer["status"], answer["citations"]), ("undocumented", []))

    def test_field_edits_preserve_approved_snapshot_and_export(self):
        self.start_session()
        root = self.approved_case("right")
        self.assertEqual(self.client.post(f"{root}/amend", json={"revision": 2, "reason": "Clarify findings"}).status_code, 201)
        edit = {"revision": 3, "fieldKey": "findings", "value": "Clarified fictional finding", "reason": "Confirmed on review"}
        current = self.client.post(f"{root}/fields", json=edit).json()
        self.assertEqual(current["revision"], 4)
        self.assertEqual(self.client.post(f"{root}/fields", json=edit).status_code, 409)
        prior = self.client.get(f"{root}/review?revision=2").json()
        self.assertEqual(prior["status"], "approved")
        self.assertNotIn("Clarified fictional finding", str(prior["fields"]))
        self.assertEqual(self.client.get(f"{root}/reports?revision=2").status_code, 200)
        self.assertEqual(self.client.post(f"{root}/approve", json={"revision": 4, "attested": True}).status_code, 200)
        answer = self.client.post(f"{root}/questions", json={"revision": 4, "question": "What were the findings?"}).json()
        self.assertEqual(answer["answer"], "Findings: Clarified fictional finding")
        self.assertEqual(answer["citations"][0]["kind"], "clinician")

    def test_report_share_is_scoped_rotatable_and_revocable(self):
        self.start_session()
        self.start_session(self.other)
        root = self.approved_case("right")
        handover = self.client.post(f"{root}/reports", json={"revision": 2, "locale": "en-IN", "artifactType": "handover"}).json()
        path = f"{root}/reports/{handover['id']}"
        self.assertEqual(self.client.post(f"{path}/share").status_code, 409)
        self.client.post(f"{path}/approve", json={"revision": 2, "version": 1, "attested": True})
        first = self.client.post(f"{path}/share").json()["token"]
        second = self.client.post(f"{path}/share").json()["token"]
        self.assertNotEqual(first, second)
        self.assertEqual(self.other.post("/api/v1/shared-report", headers={"Authorization": f"Bearer {first}"}).status_code, 404)
        shared = self.other.post("/api/v1/shared-report", headers={"Authorization": f"Bearer {second}"})
        self.assertEqual(set(shared.json()), {"locale", "artifactType", "sections"})
        self.assertEqual(self.other.get(f"{root}/review").status_code, 404)
        self.assertEqual(self.client.delete(f"{path}/share").status_code, 204)
        self.assertEqual(self.other.post("/api/v1/shared-report", headers={"Authorization": f"Bearer {second}"}).status_code, 404)

    def test_hindi_report_edit_creates_new_version(self):
        self.start_session()
        root = self.approved_case("right")
        draft = self.client.post(f"{root}/reports", json={"revision": 2, "locale": "hi-IN"}).json()
        path = f"{root}/reports/{draft['id']}"
        values = {row["key"]: row["value"] for row in draft["sections"]}
        self.assertEqual(self.client.patch(path, json={"version": 1, "values": {**values, "laterality": "बायाँ"}}).status_code, 422)
        values["findings"] = "अवलोकनों में असामान्य ऊतक दर्ज हुआ।"
        update = self.client.patch(path, json={"version": 1, "values": values})
        self.assertEqual(update.status_code, 201)
        newer = update.json()
        self.assertEqual(newer["version"], 2)
        self.assertEqual(self.client.post(f"{path}/approve", json={"revision": 2, "version": 1, "attested": True}).status_code, 409)
        self.assertEqual(self.client.post(f"{root}/reports/{newer['id']}/approve", json={"revision": 2, "version": 2, "attested": True}).status_code, 200)

    def test_family_speech_and_question_transcription(self):
        from evidence import AUDIO

        self.start_session()
        root = self.approved_case("right")
        family = self.client.post(f"{root}/reports", json={"revision": 2, "locale": "hi-IN", "artifactType": "family"}).json()
        path = f"{root}/reports/{family['id']}"
        clip = AUDIO.with_name("laterality-correction-v1.wav").read_bytes()
        with patch("main.live_available", return_value=True), patch("main.synthesize", return_value=clip) as speech, patch("main.transcribe", return_value=[{"text": "Which side?"}]):
            headers = {"Idempotency-Key": "speech"}
            self.assertEqual(self.client.post(f"{path}/speech", headers=headers).status_code, 409)
            self.client.post(f"{path}/approve", json={"revision": 2, "version": 1, "attested": True})
            self.assertEqual(self.client.post(f"{path}/speech", headers=headers).content, clip)
            self.assertEqual(speech.call_args.args[1], "hi-IN")
            result = self.client.post(f"{root}/question-transcript?revision=2",
                                      headers={"Idempotency-Key": "question", "Content-Type": "audio/wav"}, content=clip)
            self.assertEqual(result.json(), {"question": "Which side?", "revision": 2})
            self.assertEqual(self.client.get(f"{root}/review").json()["revision"], 2)

    def test_hosted_live_requires_valid_code_but_sample_remains_available(self):
        import secrets
        from main import app

        code = secrets.token_urlsafe(32)
        origin = "https://clinote.example"
        settings = {"CLINOTE_HOSTED_LIVE": "1", "CLINOTE_HOSTED_ACCESS_CODE": code,
                    "CLINOTE_HOSTED_HOURLY_LIMIT": "12", "CLINOTE_LIVE": "1", "SARVAM_API_KEY": "test",
                    "GEMINI_API_KEY": "test", "GEMINI_MODEL": "gemini-test"}
        with patch.dict(os.environ, settings), patch("main.ORIGIN", origin):
            with TestClient(app, base_url=origin, headers={"Origin": origin, "Idempotency-Key": "hosted"}) as client:
                self.assertTrue(client.get("/api/v1/capabilities").json()["liveAccessRequired"])
                self.assertEqual(client.post("/api/v1/session", json={"acknowledged": True}).status_code, 201)
                self.assertEqual(client.post("/api/v1/cases", json={"kind": "live"}).status_code, 403)
                self.assertEqual(client.post("/api/v1/cases", json={"kind": "sample"}).status_code, 201)
                self.assertEqual(client.post("/api/v1/session", json={"acknowledged": True, "accessCode": "wrong"}).status_code, 403)
                self.assertEqual(client.post("/api/v1/session", json={"acknowledged": True, "accessCode": code}).status_code, 201)
                self.assertTrue(client.get("/api/v1/capabilities").json()["sessionLiveEnabled"])
                self.assertEqual(client.post("/api/v1/cases", json={"kind": "live"}, headers={"Idempotency-Key": "live"}).status_code, 201)

    def test_live_draft_uses_uploaded_wav_and_approved_evidence(self):
        from evidence import AUDIO
        from providers import validate_evidence

        self.start_session()
        self.start_session(self.other)
        with (
            patch("main.live_available", return_value=True),
            patch("main.transcribe") as transcribe,
            patch("main.build_draft") as build,
        ):
            segment = {"id": "segment", "seq": 0, "text": "Right knee arthroscopy. Abnormal tissue was observed. No complications.",
                       "startMs": None, "endMs": None}
            transcribe.return_value = [segment]
            build.side_effect = lambda segments: validate_evidence(segments, [
                {"key": key, "segmentId": segment["id"], "quote": quote}
                for key, quote in (("procedure", "Right knee arthroscopy"), ("findings", "Abnormal tissue was observed"),
                                   ("complications", "No complications"))
            ])
            case = self.client.post("/api/v1/cases", json={"kind": "live"}, headers={"Idempotency-Key": "live"}).json()
            path = f"/api/v1/cases/{case['id']}"
            headers = {"Idempotency-Key": "upload", "Content-Type": "audio/wav"}
            self.assertEqual(self.client.post(f"{path}/live-dictation", headers=headers, content=b"invalid").status_code, 422)
            recording = AUDIO.read_bytes()
            result = self.client.post(f"{path}/live-dictation", headers=headers, content=recording)
            self.assertEqual(result.status_code, 200)
            review = result.json()
            self.assertEqual(review["origin"], "live")
            self.assertEqual(review["flags"], [])
            self.assertEqual(self.client.post(f"{path}/live-dictation", headers=headers, content=recording).json(), review)
            transcribe.assert_called_once()
            audio_path = f"{path}/audio/{review['recordingId']}"
            self.assertEqual(self.other.get(audio_path).status_code, 404)
            audio = self.client.get(audio_path, headers={"Range": "bytes=0-11"})
            self.assertEqual((audio.status_code, audio.content), (206, recording[:12]))
            transcribe.return_value = [{**segment, "text": "Correction: right side."}]
            correction = AUDIO.with_name("laterality-correction-v1.wav").read_bytes()
            proposal = self.client.post(
                f"{path}/live-correction?revision=1", headers={**headers, "Idempotency-Key": "correction"},
                content=correction,
            )
            self.assertEqual(proposal.status_code, 201)
            self.assertEqual(proposal.json()["origin"], "live")
            proposal_path = f"{path}/corrections/{proposal.json()['id']}"
            self.assertEqual(self.other.get(f"{proposal_path}/audio").status_code, 404)
            self.assertEqual(self.client.get(f"{proposal_path}/audio").content, correction)
            self.assertEqual(self.client.get(f"{path}/review").json()["revision"], 1)
            confirmed = self.client.post(f"{proposal_path}/confirm", json={"revision": 1, "replacement": "right", "reason": "Verified recording"})
            self.assertEqual(confirmed.json()["revision"], 2)
            self.assertEqual(self.client.post(f"{path}/approve", json={"revision": 2, "attested": True}).json()["status"], "approved")
            reports = self.client.get(f"{path}/reports?revision=2").json()["items"]
            self.assertEqual((reports[0]["locale"], reports[0]["status"]), ("en-IN", "released"))
            learning = self.client.post(f"{path}/reports", json={"revision": 2, "locale": "en-IN", "artifactType": "learning"}).json()
            self.assertEqual(learning["status"], "draft")
            self.assertNotIn("Abnormal tissue was observed", str(learning["sections"]))
            translated_values = {"mr-IN": "मराठी चाचणी", "ta-IN": "தமிழ் சோதனை"}

            def translate_family(sections, *, locale, plain):
                self.assertTrue(plain)
                self.assertNotIn("specimen", {row["key"] for row in sections})
                return [{**row, "value": translated_values[locale]} for row in sections]

            with patch("main.hindi_report", side_effect=translate_family) as translate:
                drafts = {}
                for locale in translated_values:
                    generated = self.client.post(
                        f"{path}/reports", headers={"Idempotency-Key": f"family-{locale}"},
                        json={"revision": 2, "locale": locale, "artifactType": "family"},
                    )
                    self.assertEqual(generated.status_code, 201)
                    draft = generated.json()
                    self.assertEqual((draft["origin"], draft["status"], draft["locale"]), ("live", "draft", locale))
                    self.assertTrue(draft["sections"][0]["sourceFieldKeys"])
                    drafts[locale] = draft
                self.assertEqual(translate.call_count, 2)

            marathi_path = f"{path}/reports/{drafts['mr-IN']['id']}"
            tamil_path = f"{path}/reports/{drafts['ta-IN']['id']}"
            speech_headers = {"Idempotency-Key": "family-speech"}
            self.assertEqual(self.client.post(f"{marathi_path}/speech", headers=speech_headers).status_code, 409)
            approved = self.client.post(f"{marathi_path}/approve", json={"revision": 2, "version": 1, "attested": True})
            self.assertEqual(approved.json()["status"], "released")
            self.assertEqual(self.client.post(f"{tamil_path}/speech", headers=speech_headers).status_code, 409)
            self.assertEqual(self.client.post(f"{tamil_path}/share").status_code, 409)
            with patch("main.synthesize", return_value=recording) as speech:
                response = self.client.post(f"{marathi_path}/speech", headers=speech_headers)
                self.assertEqual(response.content, recording)
                approved_text = "\n".join(f"{row['label']}। {row['value']}" for row in approved.json()["sections"])
                speech.assert_called_once_with(approved_text, "mr-IN")

    def test_approve_live_note_without_editing_undocumented_fields(self):
        from evidence import AUDIO
        from providers import validate_evidence

        self.start_session()
        segment = {"id": "s", "seq": 0, "text": "An appendectomy was performed.", "startMs": 0, "endMs": 1000}
        draft = validate_evidence([segment], [{"key": "procedure", "quote": "appendectomy", "segmentId": "s"}])
        with patch("main.live_available", return_value=True), patch("main.transcribe", return_value=[segment]), patch("main.build_draft", return_value=draft):
            case = self.client.post("/api/v1/cases", json={"kind": "live"}, headers={"Idempotency-Key": "create"}).json()
            path = f"/api/v1/cases/{case['id']}"
            result = self.client.post(f"{path}/live-dictation", content=AUDIO.read_bytes(),
                                      headers={"Content-Type": "audio/wav", "Idempotency-Key": "record"})
            self.assertEqual(result.status_code, 200)
            review = result.json()
            self.assertEqual({(flag["fieldKey"], flag["severity"]) for flag in review["flags"]},
                             {("findings", "warning"), ("complications", "warning"), ("side_specific", "warning")})
            payload = {"revision": 1, "attested": True}
            missing_ack = self.client.post(f"{path}/approve", json=payload)
            self.assertEqual(missing_ack.json()["error"]["code"], "UNDOCUMENTED_REVIEW_REQUIRED")
            approved = self.client.post(f"{path}/approve", json={**payload, "acknowledgeUndocumented": True})
            self.assertEqual(approved.status_code, 200)
            note = approved.json()
            self.assertEqual((note["revision"], note["status"], note["correctionHistory"]), (1, "approved", []))
            self.assertIsNone(next(field["value"] for field in note["fields"] if field["key"] == "complications"))

    def test_sarvam_timeout_preserves_audio_for_retry(self):
        from evidence import AUDIO
        from providers import ProviderError

        self.start_session()
        with patch("main.live_available", return_value=True), patch("main.transcribe", side_effect=ProviderError(503, "PROVIDER_UNAVAILABLE", "Unavailable")):
            case = self.client.post("/api/v1/cases", json={"kind": "live"}, headers={"Idempotency-Key": "live"}).json()
            path = f"/api/v1/cases/{case['id']}"
            response = self.client.post(f"{path}/live-dictation", headers={"Idempotency-Key": "failed", "Content-Type": "audio/wav"}, content=AUDIO.read_bytes())
            self.assertEqual(response.status_code, 200)
            saved = response.json()
            self.assertEqual(self.client.get(path).json()["state"], "review")
            self.assertEqual(saved["segments"], [])
            self.assertIn("Sarvam", saved["draftNotice"])
            self.assertEqual(self.client.get(f"{path}/audio/{saved['recordingId']}").content, AUDIO.read_bytes())
            retried = self.client.post(f"{path}/retry-draft", headers={"Idempotency-Key": "retry"})
            self.assertEqual(retried.status_code, 503)
            self.assertIn("recording is still saved", retried.json()["error"]["message"])

    def test_gemini_failure_preserves_audio_and_retries_saved_transcript(self):
        from evidence import AUDIO
        from providers import ProviderError, validate_evidence

        self.start_session()
        self.start_session(self.other)
        segment = {"id": "s", "seq": 0, "text": "Right knee arthroscopy. Abnormal tissue. No complications.",
                   "startMs": 0, "endMs": 1000}
        original_draft = validate_evidence([segment], [
            {"key": key, "quote": quote, "segmentId": "s"} for key, quote in
            (("procedure", "Right knee arthroscopy"), ("findings", "Abnormal tissue"), ("complications", "No complications"))
        ])
        failure = ProviderError(503, "PROVIDER_UNAVAILABLE", "Unavailable")
        with patch("main.live_available", return_value=True), patch("main.transcribe", return_value=[segment]) as transcribe, patch(
            "main.build_draft", side_effect=[failure, failure, original_draft],
        ):
            case = self.client.post("/api/v1/cases", json={"kind": "live"},
                                    headers={"Idempotency-Key": "create"}).json()
            path = f"/api/v1/cases/{case['id']}"
            saved = self.client.post(f"{path}/live-dictation", content=AUDIO.read_bytes(),
                                     headers={"Idempotency-Key": "record", "Content-Type": "audio/wav"})
            self.assertEqual(saved.status_code, 200)
            draft = saved.json()
            self.assertIn("draftNotice", draft)
            self.assertTrue(draft["flags"])
            self.assertEqual(self.client.get(f"{path}/audio/{draft['recordingId']}").content, AUDIO.read_bytes())
            self.assertEqual(self.other.post(f"{path}/retry-draft", headers={"Idempotency-Key": "other"}).status_code, 404)
            self.assertEqual(self.client.post(f"{path}/retry-draft", headers={"Idempotency-Key": "retry1"}).status_code, 503)
            self.assertIn("draftNotice", self.client.get(f"{path}/review").json())
            retry = self.client.post(f"{path}/retry-draft", headers={"Idempotency-Key": "retry2"}).json()
            self.assertNotIn("draftNotice", retry)
            self.assertEqual(retry["recordingId"], draft["recordingId"])
            self.assertEqual(retry["flags"], [])
            transcribe.assert_called_once()
