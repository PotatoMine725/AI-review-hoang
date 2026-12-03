"""A/B giọng đọc VieNeu cho lời thoại trộn Việt-Anh và ngắt nghỉ. Chạy trong venv spike:

    cd be/spikes/p1-tts-vi/vieneu
    uv run python ab_mixed_lang.py --out D:/tmp/tts-fix --device cpu --backend onnx

  A (cũ)  = bảng phiên âm kiểu Piper + max_chars=60, không thêm phẩy.
  B (mới) = bảng VieNeu mới (để nguyên tiếng Anh) + phẩy trước từ nối + max_chars=160 (mặc định của worker).

Ra <out>/A_old/*.wav, <out>/B_new/*.wav, <out>/ab-report.md. Báo cáo gồm lời đã chuẩn hoá, phoneme mà g2p của VieNeu
dùng (để thấy "Phri" bị đọc thành "pi-ếch-ri"), cách SDK cắt chunk, và các khoảng nghỉ đo trên wav.
Số đo chỉ là chỉ báo; phải nghe bằng tai.
"""

from __future__ import annotations

import argparse
import sys
import time
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, ".")
sys.path.insert(0, "../common/src")
from adapter import VieNeuTTS  # noqa: E402
from tts_common.normalize import normalize_vi  # noqa: E402
from tts_common.pronunciations import PIPER_PRONUNCIATIONS, pronunciations_for  # noqa: E402
from vieneu_utils.phonemize_text import normalize_to_chunks_v3_with_gaps, phonemize_text  # noqa: E402

SENTENCES = [
    ("s01", "Khám phá ngay gói Individual Free để bắt đầu học tập nội dung cốt lõi."),
    ("s02", "AI So Easy mang đến nền tảng nâng cấp kỹ năng làm việc thực tế cho bạn."),
    ("s03", "Công cụ giúp các bộ phận làm việc thông minh và hiệu quả hơn mỗi ngày."),
    ("s04", "Gói Pro có giá ba trăm nghìn mỗi tháng, còn gói Premium dành cho doanh nghiệp."),
    ("s05", "Bạn được dùng thử Free trong bảy ngày nhưng vẫn giữ nguyên toàn bộ tính năng Pro."),
    ("s06", "FREE ship toàn quốc cho mọi đơn hàng online từ hôm nay."),
    ("s07", "Chỉ cần upload file PDF lên app, mọi thao tác merge và compress diễn ra ngay trên trình duyệt."),
]
VOICE = "Hải Đăng"
VARIANTS = {
    "A_old": dict(table=PIPER_PRONUNCIATIONS, clause_breaks=False, max_chars=60),
    "B_new": dict(table=pronunciations_for("vieneu"), clause_breaks=True, max_chars=160),
}


def pauses(pcm: np.ndarray, sr: int, thresh_db: float = -42.0, min_s: float = 0.18) -> list[tuple[float, float]]:
    """Khoảng im lặng >= min_s nằm GIỮA tiếng nói: [(thời điểm bắt đầu, độ dài)] theo giây."""
    win = int(0.01 * sr)
    n = len(pcm) // win
    env = np.abs(pcm[: n * win].astype(np.float32) / 32768).reshape(n, win).mean(1)
    voiced = np.flatnonzero(env > 10 ** (thresh_db / 20))
    if not voiced.size:
        return []
    out, start = [], None
    for i in range(int(voiced[0]), int(voiced[-1]) + 1):
        if env[i] <= 10 ** (thresh_db / 20):
            start = i if start is None else start
        elif start is not None:
            if (i - start) * 0.01 >= min_s:
                out.append((round(start * 0.01, 2), round((i - start) * 0.01, 2)))
            start = None
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=Path("output/mixed-lang-ab"))
    ap.add_argument("--device", default="cpu")
    ap.add_argument("--backend", default="onnx")
    a = ap.parse_args()
    tts = VieNeuTTS(a.out / "_tmp", device=a.device, backend=a.backend)
    rows = ["# A/B giọng đọc VieNeu (Hải Đăng)", "", "A = cũ (bảng phiên âm Piper, max_chars 60). B = mới.", ""]
    for sid, text in SENTENCES:
        rows += [f"## {sid}: {text}", ""]
        for name, v in VARIANTS.items():
            spoken = normalize_vi(text, v["table"], clause_breaks=v["clause_breaks"])
            chunks, gaps = normalize_to_chunks_v3_with_gaps(spoken, max_chars=v["max_chars"])
            d = a.out / name
            d.mkdir(parents=True, exist_ok=True)
            t0 = time.time()
            res = tts.synthesize(spoken, VOICE, max_chars=v["max_chars"])
            dst = d / f"{sid}.wav"
            Path(res.path).replace(dst)
            with wave.open(str(dst), "rb") as w:
                pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
                sr = w.getframerate()
            rows += [
                f"**{name}** ({res.duration_s:.2f}s, sinh {time.time() - t0:.1f}s)",
                f"- đọc: `{spoken}`",
                f"- phoneme: `{phonemize_text(spoken)}`",
                f"- chunk SDK: {chunks} gap={gaps}",
                f"- nghỉ giữa câu >=0,18s (bắt đầu s, dài s): {pauses(pcm, sr)}",
                "",
            ]
            print(name, sid, f"{res.duration_s:.2f}s", pauses(pcm, sr))
    (a.out / "ab-report.md").write_text("\n".join(rows), encoding="utf-8")
    print("report:", a.out / "ab-report.md")


if __name__ == "__main__":
    main()
