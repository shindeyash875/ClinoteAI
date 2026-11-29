"""Build a timed synthetic fixture from individual spoken lines."""

import json
import wave
from pathlib import Path

directory = Path(__file__).parent
segments = []
frames = 0
lines = (directory / "sample-lines.txt").read_text(encoding="utf-8").splitlines()

with wave.open(str(directory / "laterality-v1.wav"), "wb") as output:
    for index, line in enumerate(lines):
        with wave.open(str(directory / "sample-parts" / f"{index}.wav"), "rb") as part:
            rate = part.getframerate()
            if index == 0:
                output.setparams(part.getparams())
            count = part.getnframes()
            output.writeframes(part.readframes(count))
        segments.append({"text": line, "startMs": frames * 1000 // rate, "endMs": (frames + count) * 1000 // rate})
        gap = rate // 3
        output.writeframes(b"\x00" * gap * output.getsampwidth() * output.getnchannels())
        frames += count + gap

(directory / "laterality-v1.json").write_text(json.dumps(segments, indent=2) + "\n", encoding="utf-8")
