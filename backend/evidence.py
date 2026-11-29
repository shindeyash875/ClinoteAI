"""Build a review from a versioned, fictional, audio-aligned fixture."""

import json
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

FIXTURE_ID = "laterality-v1"
FIXTURES = Path(__file__).parent / "fixtures"
AUDIO = FIXTURES / f"{FIXTURE_ID}.wav"


def fixture_review(recording_id):
    segments = json.loads((FIXTURES / f"{FIXTURE_ID}.json").read_text(encoding="utf-8"))
    for index, segment in enumerate(segments):
        segment.update(id=str(uuid5(NAMESPACE_URL, f"clinote:{recording_id}:{index}")), seq=index)

    def citation(index, quote):
        segment = segments[index]
        start = segment["text"].index(quote)
        return {"segmentId": segment["id"], "quote": quote, "startChar": start, "endChar": start + len(quote)}

    fields = [
        ("procedure", "knee arthroscopy", [citation(0, "knee arthroscopy")]),
        ("laterality", None, [citation(1, "left side"), citation(2, "right side")]),
        ("findings", segments[3]["text"], [citation(3, segments[3]["text"])]),
        ("complications", "No complications were observed.", [citation(4, "No complications were observed.")]),
        ("side_specific", True, [citation(1, "left side"), citation(2, "right side")]),
        ("indication", None, []),
        ("specimen", None, []),
        ("postoperative_plan", None, []),
    ]
    return {
        "segments": segments,
        "fields": [
            {"key": key, "value": value, "sourceKind": "unknown" if value is None else "transcript",
             "citations": citations, "correctionId": None}
            for key, value, citations in fields
        ],
        "flags": [{"code": "CONFLICTING_STATEMENTS", "fieldKey": "laterality", "severity": "blocking",
                   "segmentIds": [segments[1]["id"], segments[2]["id"]]}],
    }
