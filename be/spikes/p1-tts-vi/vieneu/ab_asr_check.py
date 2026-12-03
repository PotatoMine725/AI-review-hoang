"""Chỉ báo khách quan cho A/B của `ab_mixed_lang.py`: chép lại wav bằng Whisper (không phải thước đo tuyệt đối, nhưng
nếu Whisper nghe "Free" thành "factory"/"Pedro" thì người nghe cũng khó nhận ra từ đó). Chạy sau `ab_mixed_lang.py`:

    uv run --no-project --with faster-whisper python ab_asr_check.py D:/tmp/tts-fix

Tự đọc wav bằng `wave` (không qua PyAV) vì faster-whisper + PyAV mới đang lệch phiên bản ở một số máy.
"""
import sys
import wave

import numpy as np
from faster_whisper import WhisperModel

OUT = sys.argv[1] if len(sys.argv) > 1 else "output/mixed-lang-ab"
m = WhisperModel("small", device="cpu", compute_type="int8")


def load(p):
    with wave.open(p) as w:
        sr = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    n = int(len(x) * 16000 / sr)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)


for sid in ["s01", "s02", "s03", "s04", "s05", "s06", "s07"]:
    for v in ["A_old", "B_new"]:
        for lang in ["vi", "en"]:
            segs, _ = m.transcribe(load(f"{OUT}/{v}/{sid}.wav"), language=lang, beam_size=5)
            print(v, sid, lang, "|", " ".join(s.text.strip() for s in segs))
