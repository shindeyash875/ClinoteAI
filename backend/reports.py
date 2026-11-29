"""Render reports from the exact approved fictional note."""

from html import escape

LABELS = {
    "procedure": ("Procedure", "प्रक्रिया"),
    "laterality": ("Side", "शरीर का पक्ष"),
    "findings": ("Findings", "अवलोकन"),
    "complications": ("Complications", "जटिलताएँ"),
    "side_specific": ("Side-specific procedure", "किसी एक पक्ष पर की गई प्रक्रिया"),
    "indication": ("Indication", "प्रक्रिया का कारण"),
    "specimen": ("Specimen", "नमूना"),
    "postoperative_plan": ("Postoperative plan", "प्रक्रिया के बाद की योजना"),
}
HINDI_VALUES = {
    "procedure": ("knee arthroscopy", "घुटने की आर्थ्रोस्कोपी"),
    "laterality": ("right", "दायाँ"),
    "findings": (
        "The abnormal tissue was documented in the operative findings.",
        "ऑपरेशन के अवलोकनों में असामान्य ऊतक का उल्लेख किया गया था।",
    ),
    "complications": ("No complications were observed.", "कोई जटिलता नहीं देखी गई।"),
    "side_specific": (True, "हाँ"),
    "indication": (None, "दर्ज नहीं है"),
    "specimen": (None, "दर्ज नहीं है"),
    "postoperative_plan": (None, "दर्ज नहीं है"),
}


def sections_for(fields: list[dict], locale: str, artifact_type: str = "operative") -> list[dict] | None:
    values = {field["key"]: field["value"] for field in fields}
    if artifact_type == "handover":
        return handover_sections(values)
    if artifact_type == "learning":
        return learning_sections(values)
    if artifact_type == "family":
        if locale != "hi-IN" or values != {key: expected for key, (expected, _) in HINDI_VALUES.items()}:
            return None
        return [
            {"key": "family_procedure", "label": "क्या किया गया",
             "value": "डॉक्टर ने दाएँ घुटने के अंदर एक छोटे कैमरे से देखा।",
             "sourceFieldKeys": ["procedure", "laterality"]},
            {"key": "family_findings", "label": "डॉक्टर ने क्या दर्ज किया",
             "value": "डॉक्टर ने कुछ ऐसे ऊतक का उल्लेख किया जो सामान्य से अलग थे।",
             "sourceFieldKeys": ["findings"]},
            {"key": "family_complications", "label": "क्या कोई समस्या देखी गई",
             "value": "कोई जटिलता नहीं देखी गई।",
             "sourceFieldKeys": ["complications"]},
            {"key": "family_follow_up", "label": "आगे की योजना",
             "value": "आगे की देखभाल की योजना इस रिपोर्ट में दर्ज नहीं है।",
             "sourceFieldKeys": ["postoperative_plan"]},
        ]
    if locale == "hi-IN":
        if values != {key: expected for key, (expected, _) in HINDI_VALUES.items()}:
            return None
        return [{"key": key, "label": LABELS[key][1], "value": translation}
                for key, (_, translation) in HINDI_VALUES.items()]
    return [{"key": key, "label": LABELS[key][0],
             "value": "Not documented" if value is None else {True: "Yes", False: "No"}.get(value, value)}
            for key, value in values.items()]


def handover_sections(values: dict) -> list[dict]:
    rows = []
    for key, label in (
        ("procedure", "Procedure"),
        ("laterality", "Documented side"),
        ("findings", "Observation"),
        ("complications", "Documented complications"),
        ("postoperative_plan", "Documented plan"),
    ):
        rows.append({"key": f"handover_{key}", "label": label,
                     "value": values[key] if values[key] is not None else "Not documented",
                     "sourceFieldKeys": [key]})
    missing = [key for key in ("postoperative_plan", "indication", "specimen") if values[key] is None]
    rows.append({"key": "handover_open", "label": "Open documentation questions",
                 "value": ", ".join(LABELS[key][0] for key in missing) if missing else "None flagged in these fields.",
                 "sourceFieldKeys": missing})
    return rows


def learning_sections(values: dict) -> list[dict] | None:
    # Release only authored educational sentences for a known fictional fixture.
    # Raw free text, recording, case history, and identifiers never enter this artifact.
    expected = {key: value for key, (value, _) in HINDI_VALUES.items()}
    if values.get("laterality") not in ("left", "right"):
        return None
    expected["laterality"] = values["laterality"]
    if values != expected:
        return None
    return [
        {"key": "learning_procedure", "label": "Documented procedure",
         "value": "This fictional note documents a knee arthroscopy.", "sourceFieldKeys": ["procedure"]},
        {"key": "learning_findings", "label": "Observation",
         "value": "The note records abnormal tissue without assigning a diagnosis.", "sourceFieldKeys": ["findings"]},
        {"key": "learning_complications", "label": "Documentation example",
         "value": "The note explicitly states that no complications were observed.", "sourceFieldKeys": ["complications"]},
    ]


def learning_from_structure(fields: list[dict]) -> list[dict]:
    """Derive educational prompts from field presence without including live dictation."""
    documented = {field["key"] for field in fields if field["value"] is not None}
    exercises = (
        ("procedure", "Procedure documentation", "Review how to name a procedure clearly in an operative note."),
        ("laterality", "Laterality documentation", "Discuss how to record the correct side and resolve contradictory wording."),
        ("findings", "Observations", "Practice writing a direct observation without adding an unsupported interpretation."),
        ("complications", "Complications", "Distinguish an explicit negative statement from an undocumented field."),
        ("postoperative_plan", "Plans", "Practice separating a documented plan from open documentation questions."),
    )
    return [{"key": f"learning_{key}", "label": label, "value": value, "sourceFieldKeys": [key]}
            for key, label, value in exercises if key in documented]


def printable_report(report: dict) -> str:
    hindi = report["locale"] == "hi-IN"
    artifact = report.get("artifactType")
    if artifact == "family":
        title = {"hi-IN": "परिवार के लिए सरल जानकारी", "mr-IN": "कुटुंबासाठी सोपी माहिती",
                 "ta-IN": "குடும்பத்திற்கான எளிய விளக்கம்"}[report["locale"]]
    elif artifact == "handover":
        title = "Care-team handover"
    elif artifact == "learning":
        title = "Intern learning notes"
    else:
        title = "शल्य प्रक्रिया की रिपोर्ट" if hindi else "Operative report"
    disclosure = ("काल्पनिक उदाहरण · मानव समीक्षा के बाद स्वीकृत"
                  if hindi else "Fictional case · Approved by a demo reviewer")
    provenance = "स्रोत संशोधन" if hindi else "Source revision"
    audit_line = (
        "<p>Educational copy · Reviewed for identifying information</p>"
        if artifact == "learning"
        else f"<p>{provenance} {report['sourceRevision']} · {escape(report['reviewedAt'])}</p>"
    )
    body = "".join(f"<dt>{escape(item['label'])}</dt><dd>{escape(item['value'])}</dd>"
                   for item in report["sections"])
    return (
        f"<!doctype html><html lang=\"{report['locale']}\"><meta charset=\"utf-8\">"
        f"<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>{title}</title>"
        "<style>body{max-width:44rem;margin:2rem auto;padding:0 1rem;font:1rem/1.6 system-ui}"
        "dt{font-weight:bold}dd{margin:0 0 .75rem}</style>"
        f"<main><h1>{title}</h1><p>{disclosure}</p>"
        f"{audit_line}"
        f"<dl>{body}</dl></main></html>"
    )
