"""Quay tay tư liệu cho một sản phẩm đã có (chạy trong services/worker, cần ffmpeg và Chromium):

    uv run python -m worker.capture <product_id> <url>

Ghi vào `WORKER_PRODUCT_ASSETS_DIR/<product_id>/`. Job `crawl` tự làm việc này khi phân tích sản
phẩm; lệnh này dành cho sản phẩm đã phân tích từ trước.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from worker.capture.site import CaptureError, capture_site
from worker.m1.extract.__main__ import load_env
from worker.settings import Settings


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m worker.capture", description=__doc__)
    parser.add_argument("product_id")
    parser.add_argument("url")
    args = parser.parse_args()
    load_env(Path(".env"))
    settings = Settings.from_env()
    try:
        out = capture_site(args.url, args.product_id, settings.product_assets_dir)
    except CaptureError as e:
        print(f"lỗi: {e}", file=sys.stderr)
        return 1
    print(f"đã quay {out.duration_s:.1f} s vào {out.directory}: {', '.join(out.asset_ids)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
