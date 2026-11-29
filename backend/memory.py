"""Present approved observations without generating additional clinical claims."""

import re

from reports import LABELS

QUESTION_FIELDS = {
    "laterality": r"\b(side|laterality|left|right)\b|किस तरफ|कौन सा घुटना",
    "procedure": r"\b(procedure|surgery|operation)\b|ऑपरेशन|प्रक्रिया",
    "findings": r"\b(findings?|tissue|observations?)\b|अवलोकन",
    "complications": r"\b(complications?|problems?)\b|जटिलत",
    "postoperative_plan": r"\b(plan|follow[- ]?up|aftercare|next steps)\b|आगे की योजना",
    "specimen": r"\b(specimen|samples?)\b|नमूना",
    "indication": r"\b(indication|reason for)\b|प्रक्रिया का कारण",
}


def observation(review: dict, field: dict) -> dict | None:
    if field["value"] is None:
        return None
    segments = {segment["id"]: segment for segment in review["segments"]}
    links = []
    retained = []
    for citation in field["citations"]:
        segment = segments[citation["segmentId"]]
        link = {"quote": citation["quote"], "startMs": segment["startMs"], "endMs": segment["endMs"],
                "sourceSequence": segment["seq"], "recordingId": review["recordingId"], "kind": "transcript"}
        if field["correctionId"]:
            retained.append(link)
        else:
            links.append(link)
    if field["correctionId"]:
        correction = next(change for change in review["correctionHistory"] if change["id"] == field["correctionId"])
        links.append({"quote": correction["reason"], "kind": "clinician", "correctionId": correction["id"],
                      "hasAudio": correction["method"] == "voice"})
    if not links:
        return None
    offset = min((link["startMs"] for link in links if link.get("startMs") is not None), default=None)
    sequence = min((link["sourceSequence"] for link in links + retained if "sourceSequence" in link), default=None)
    return {"key": field["key"], "label": LABELS[field["key"]][0], "value": field["value"],
            "eventTime": None, "recordingOffsetMs": offset, "sourceSequence": sequence,
            "citations": links, "priorCitations": retained}


def timeline(review: dict, query: str) -> list[dict]:
    search = query.casefold().split()
    entries = []
    for field in review["fields"]:
        if field["key"] == "side_specific":
            continue
        row = observation(review, field)
        if row and all(word in f"{row['label']} {row['value']}".casefold() for word in search):
            entries.append(row)
    return sorted(entries, key=lambda row: (row["sourceSequence"] is None, row["sourceSequence"] or 0, row["key"]))


def answer_question(review: dict, question: str) -> dict:
    if re.search(r"\b(should|recommend|diagnos\w*|dose|dosage|treatment advice)\b", question, re.I):
        keys = []
    else:
        keys = [key for key, pattern in QUESTION_FIELDS.items() if re.search(pattern, question, re.I)]
    # A topic modifier such as "side of the procedure" still identifies one field.
    if len(keys) > 1 and "procedure" in keys:
        keys.remove("procedure")
    fields = {field["key"]: field for field in review["fields"]}
    row = observation(review, fields[keys[0]]) if len(keys) == 1 and keys[0] in fields else None
    if row is None:
        return {"revision": review["revision"], "status": "undocumented", "answer": "This question could not be answered from the approved note.", "citations": []}
    return {"revision": review["revision"], "status": "answered", "answer": f"{row['label']}: {row['value']}",
            "citations": row["citations"]}
