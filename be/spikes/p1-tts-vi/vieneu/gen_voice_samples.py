"""Sinh clip mẫu (mp3) cho từng giọng trong catalog worker → fe/public/voices/<slug>.mp3.

Chạy trong venv của spike, cwd = thư mục này (cần ffmpeg trong PATH):
    uv run python gen_voice_samples.py --device cpu --backend onnx [--only "Hải Đăng"] [--force]
Giọng lấy từ be/services/worker/src/worker/produce/catalog.py, nên thêm giọng mới ở đó rồi chạy lại.
"""
# pyright: reportMissingImports=false
from __future__ import annotations

import argparse
import ast
import re
import subprocess
import sys
import tempfile
import unicodedata
from pathlib import Path

sys.path.insert(0, ".")
sys.path.insert(0, "../common/src")

ROOT = Path(__file__).resolve().parents[4]  # repo monorepo
CATALOG = ROOT / "be/services/worker/src/worker/produce/catalog.py"
OUT = ROOT / "fe/public/voices"
SAMPLE = "Xin chào, đây là giọng đọc mẫu cho video giới thiệu sản phẩm của bạn."


def slug(value: str) -> str:  # giống slug() trong fe/src/features/pipeline/model.ts
    s = unicodedata.normalize("NFD", value)
    s = "".join(c for c in s if unicodedata.category(c) != "Mn").replace("đ", "d").replace("Đ", "D").lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def voice_ids() -> list[str]:
    tree = ast.parse(CATALOG.read_text(encoding="utf-8"))
    return [
        n.args[0].value
        for n in ast.walk(tree)
        if isinstance(n, ast.Call) and getattr(n.func, "id", "") == "Voice" and n.args
        and isinstance(n.args[0], ast.Constant)
    ]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--device", default="cpu")
    ap.add_argument("--backend", default="onnx")
    ap.add_argument("--only", help="chỉ sinh giọng này")
    ap.add_argument("--force", action="store_true", help="ghi đè clip đã có")
    a = ap.parse_args()

    from adapter import VieNeuTTS
    from tts_common.normalize import normalize_vi
    from tts_common.pronunciations import pronunciations_for

    catalog = voice_ids()
    if a.only and a.only not in catalog:
        sys.exit(f"--only {a.only!r} không có trong catalog.py: {', '.join(catalog)}")
    voices = [v for v in catalog if not a.only or v == a.only]
    OUT.mkdir(parents=True, exist_ok=True)
    spoken = normalize_vi(SAMPLE, pronunciations_for("vieneu"))
    with tempfile.TemporaryDirectory() as tmp:
        tts = VieNeuTTS(Path(tmp), device=a.device, backend=a.backend)
        for v in voices:
            dst = OUT / f"{slug(v)}.mp3"
            if dst.exists() and not a.force:
                print(f"skip {v}")
                continue
            wav = tts.synthesize(spoken, v).path
            part = dst.with_name(dst.name + ".part")  # ghi ra file tạm, xong mới đổi tên: lỗi giữa chừng không để lại clip hỏng
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-b:a", "64k", "-f", "mp3", str(part)],
                check=True,
            )
            part.replace(dst)
            print(f"ok   {v} -> {dst.name} ({dst.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
