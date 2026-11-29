import json
import unittest
from unittest.mock import patch

from providers import ProviderError, build_draft, hindi_report, transcribe, validate_evidence


class ProviderTests(unittest.TestCase):
    def test_sarvam_alignment_and_fallback(self):
        with patch.dict("os.environ", {"SARVAM_API_KEY": "test"}), patch("providers.request_json") as request:
            request.return_value = {
                "transcript": "Right side.",
                "segments": [{"text": "Right side.", "start": 0.1, "end": 0.8}],
            }
            segment = transcribe(b"wav", 1000)[0]
            self.assertEqual((segment["startMs"], segment["endMs"]), (100, 800))
            self.assertIn(b"timestamp_granularity", request.call_args.args[1])
            request.return_value["segments"][0]["text"] = "Something else"
            segment = transcribe(b"wav", 1000)[0]
            self.assertEqual((segment["text"], segment["startMs"], segment["endMs"]), ("Right side.", None, None))

    def test_word_timestamps_keep_contradictory_statements_separate(self):
        transcript = "Left side. Right side."
        words = [{"text": token, "start": start, "end": start + 0.2}
                 for token, start in zip(transcript.split(), (0.1, 0.4, 1.2, 1.5))]
        with patch.dict("os.environ", {"SARVAM_API_KEY": "test"}), patch("providers.request_json") as request:
            request.return_value = {"transcript": transcript, "words": words}
            segments = transcribe(b"wav", 2000)
            self.assertEqual([(s["text"], s["startMs"], s["endMs"]) for s in segments],
                             [("Left side.", 100, 600), ("Right side.", 1200, 1700)])
            words[2]["text"] = "Other"
            self.assertIsNone(transcribe(b"wav", 2000)[0]["startMs"])

    def test_gemini_exact_evidence_only(self):
        segments = [{"id": "s1", "text": "Arthroscopy on the left side. The right side was also mentioned."}]
        candidates = [
            {"key": "procedure", "quote": "Arthroscopy", "segmentId": "s1"},
            {"key": "findings", "quote": "Invented finding", "segmentId": "s1"},
        ]
        with patch.dict("os.environ", {"GEMINI_MODEL": "gemini-test", "GEMINI_API_KEY": "test"}), patch("providers.request_json") as request:
            request.return_value = {"candidates": [{"content": {"parts": [{"text": json.dumps(candidates)}]}}]}
            review = build_draft(segments)
            self.assertEqual(review["fields"][0]["value"], "Arthroscopy")
            self.assertTrue(any(flag["code"] == "UNSUPPORTED_EVIDENCE" for flag in review["flags"]))
            self.assertTrue(any(flag["code"] == "CONFLICTING_STATEMENTS" for flag in review["flags"]))
            sent = json.loads(request.call_args.args[1])
            self.assertEqual(sent["generationConfig"]["responseMimeType"], "application/json")

    def test_unrelated_right_is_not_laterality(self):
        review = validate_evidence([{"id": "s1", "text": "Everything went right today."}], [])
        side = next(field for field in review["fields"] if field["key"] == "laterality")
        self.assertIsNone(side["value"])

    def test_hindi_translation_preserves_numbers_and_controlled_fields(self):
        sections = [{"key": "procedure", "label": "प्रक्रिया", "value": "2 observations"},
                    {"key": "laterality", "label": "पक्ष", "value": "right"}]
        with patch.dict("os.environ", {"GEMINI_MODEL": "gemini-test", "GEMINI_API_KEY": "test"}), patch("providers.request_json") as request:
            def translate(text):
                request.return_value = {"candidates": [{"content": {"parts": [{"text": json.dumps({"procedure": text})}]}}]}
                return hindi_report(sections)
            translated = translate("2 अवलोकन")
            self.assertEqual([row["value"] for row in translated], ["2 अवलोकन", "दायाँ"])
            with self.assertRaises(ProviderError):
                translate("3 अवलोकन")

    def test_family_translation_preserves_source_and_validates_tamil_script(self):
        sections = [{"key": "procedure", "label": "என்ன செய்யப்பட்டது", "value": "2 observations",
                     "sourceFieldKeys": ["procedure"]},
                    {"key": "laterality", "label": "உடலின் பக்கம்", "value": "left"},
                    {"key": "postoperative_plan", "label": "அடுத்த திட்டம்", "value": None}]
        with patch.dict("os.environ", {"GEMINI_MODEL": "gemini-test", "GEMINI_API_KEY": "test"}), patch("providers.request_json") as request:
            def translate(value):
                request.return_value = {"candidates": [{"content": {"parts": [{"text": json.dumps({"procedure": value})}]}}]}
                return hindi_report(sections, plain=True, locale="ta-IN")

            rows = translate("2 கவனிப்புகள்")
            self.assertEqual([row["value"] for row in rows], ["2 கவனிப்புகள்", "இடது பக்கம்", "பதிவு செய்யப்படவில்லை"])
            self.assertEqual(rows[0]["sourceFieldKeys"], ["procedure"])
            with self.assertRaises(ProviderError):
                translate("2 observations")
            with self.assertRaises(ProviderError):
                translate("3 கவனிப்புகள்")

    def test_additional_observations_preserve_only_distinct_exact_quotes(self):
        segments = [
            {"id": "first", "text": "A 4 millimeter shaver was used."},
            {"id": "second", "text": "The joint was irrigated."},
        ]
        entries = [
            {"key": "additional_observation", "segmentId": "second", "quote": "The joint was irrigated."},
            {"key": "additional_observation", "segmentId": "first", "quote": "A 4 millimeter shaver was used."},
            {"key": "additional_observation", "segmentId": "first", "quote": "A 4 millimeter shaver was used."},
            {"key": "additional_observation", "segmentId": "first", "quote": "A 9 millimeter shaver was used."},
        ]
        review = validate_evidence(segments, entries)
        self.assertEqual([row["segmentId"] for row in review["additionalObservations"]], ["first", "second"])
        self.assertTrue(any(flag["fieldKey"] == "procedure" for flag in review["flags"]))
