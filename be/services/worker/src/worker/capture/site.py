"""Quay một "site tour": mở trang, lướt xuống từng đoạn, ghi hình, chụp khung đầu làm ảnh hook.

Dùng lại bộ chạy action-script của `worker.demo` (con trỏ giả, `recordVideo`, ffmpeg) nhưng script
do code sinh, không có LLM và không có thao tác nhập liệu: chỉ `goto`, chờ và cuộn. Nhờ vậy quay
được trang bất kỳ mà không cần hiểu giao diện; clip chỉ minh hoạ trang chủ, không chứng minh một
tính năng cụ thể.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from worker.demo.encode import build_asset, probe_duration, to_mp4
from worker.demo.errors import DemoError
from worker.demo.recorder import StepFailure, replay
from worker.demo.schema import ActionScript, Goto, Scroll, Step, Viewport, Wait
from worker.produce.assets import Asset, AssetsFile

ASSETS_FILE = "assets.json"
PERMITTED_FILE = "permitted_assets.json"
# 1800×1080 = tỉ lệ 5:3 của khung trình duyệt trong layout; crop lấy trọn viewport.
VIEWPORT = Viewport(width=1800, height=1080)
SCROLLS = 7  # số lần cuộn xuống
SCROLL_DY = 600
HERO_AT_S = 0.6  # khung ảnh hook lấy sau mốc trang tải xong chừng này


class CaptureError(Exception):
    """Không quay được (trang không mở, thiếu ffmpeg, Playwright lỗi...)."""


@dataclass
class CaptureOutcome:
    directory: Path
    asset_ids: list[str]
    duration_s: float
    warnings: list[str] = field(default_factory=list)

    def manifest(self) -> dict[str, Any]:
        return {
            "status": "completed",
            "dir": str(self.directory),
            "asset_ids": self.asset_ids,
            "duration_s": round(self.duration_s, 2),
            "warnings": self.warnings,
        }


def product_dir(root: str | Path, product_id: str) -> Path:
    return Path(root).expanduser().absolute() / product_id


def product_assets_path(root: str | Path, product_id: str) -> Path | None:
    """`assets.json` đã quay của sản phẩm; None nếu chưa quay."""
    path = product_dir(root, product_id) / ASSETS_FILE
    return path if path.is_file() else None


def load_product_permitted_assets(root: str | Path, product_id: str) -> list[dict[str, Any]] | None:
    """Allowlist M2 đã quay của sản phẩm; None nếu chưa quay. File hỏng thì coi như chưa có."""
    path = product_dir(root, product_id) / PERMITTED_FILE
    try:
        items = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(items, list) or not all(isinstance(i, dict) for i in items):
        return None
    return items


def _slug(url: str) -> str:
    host = (urlsplit(url).hostname or "site").removeprefix("www.")
    return re.sub(r"[^a-z0-9]+", "-", host.lower()).strip("-")[:40] or "site"


def tour_script(url: str, asset_id: str) -> ActionScript:
    steps: list[Step] = [Goto(op="goto", url=url), Wait(op="wait", ms=1200)]
    for _ in range(SCROLLS):
        steps += [Scroll(op="scroll", dy=SCROLL_DY), Wait(op="wait", ms=900)]
    return ActionScript(
        asset_id=asset_id,
        url=url,
        viewport=VIEWPORT,
        crop=(0, 0, VIEWPORT.width, VIEWPORT.height),
        steps=steps,
        generated_by="site tour (code, không LLM)",
    )


def _extract_frame(mp4: Path, at_s: float, jpg: Path) -> None:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise CaptureError("không tìm thấy ffmpeg trong PATH")
    jpg.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(
        [ffmpeg, "-y", "-loglevel", "error", "-ss", f"{at_s:.2f}", "-i", str(mp4),
         "-frames:v", "1", "-q:v", "2", str(jpg)],
        capture_output=True, text=True,
    )  # fmt: skip
    if r.returncode != 0 or not jpg.is_file():
        raise CaptureError(f"ffmpeg không chụp được khung hình: {r.stderr.strip()[-300:]}")


def capture_site(
    url: str,
    product_id: str,
    root: str | Path,
    *,
    chromium_path: str | None = None,
    headless: bool = True,
) -> CaptureOutcome:
    """Quay `url` rồi ghi `assets.json` và `permitted_assets.json` vào thư mục của sản phẩm.

    Ghi vào thư mục tạm rồi đổi tên nên lần quay lỗi không làm hỏng bộ tư liệu đang có.
    """
    slug = _slug(url)
    clip_id, shot_id = f"tour-{slug}", f"shot-{slug}"
    target = product_dir(root, product_id)
    work = Path(tempfile.mkdtemp(prefix="capture-", dir=_parent(target)))
    raw = Path(tempfile.mkdtemp(prefix="capture-raw-"))
    try:
        script = tour_script(url, clip_id)
        try:
            result = replay(
                script, fixtures_dir=work, record_dir=raw, chromium_path=chromium_path,
                headless=headless,
            )  # fmt: skip
        except StepFailure as e:
            raise CaptureError(f"không quay được {url}: {e}") from e
        except Exception as e:  # noqa: BLE001 - Playwright/driver lỗi lạ cũng là lỗi quay
            raise CaptureError(f"không quay được {url}: {type(e).__name__}: {e}") from e
        if not result.webm:
            raise CaptureError("Playwright không trả file video")
        mp4 = work / "clips" / f"{clip_id}.mp4"
        try:
            to_mp4(result.webm, mp4)
            duration = probe_duration(mp4)
        except DemoError as e:
            raise CaptureError(str(e)) from e
        _extract_frame(mp4, min(result.start_s + HERO_AT_S, max(duration - 0.1, 0.0)),
                       work / "images" / f"{shot_id}.jpg")  # fmt: skip

        clip: Asset = build_asset(script, result, duration, f"clips/{clip_id}.mp4").model_copy(
            update={"anchor": "start", "source": "Playwright tự quay trang sản phẩm (site tour)"}
        )
        shot = Asset(
            kind="image",
            path=f"images/{shot_id}.jpg",
            source="Playwright chụp trang sản phẩm (site tour)",
        )
        assets = AssetsFile(
            note=f"Tự quay từ {url}",
            product_id=product_id,
            assets={clip_id: clip, shot_id: shot},
            scene_assets={"s01": shot_id},  # ảnh của cảnh hook: trang chủ của chính sản phẩm
        )
        (work / ASSETS_FILE).write_text(
            json.dumps(assets.model_dump(mode="json", exclude_none=True), ensure_ascii=False,
                       indent=2) + "\n",
            encoding="utf-8",
        )  # fmt: skip
        permitted = [
            {
                "asset_id": clip_id,
                "product_id": product_id,
                "kind": "screen_recording",
                "source_id": None,
                "allowed_use": ["internal_demo"],
                "rights_basis": (
                    f"Clip tự quay bằng Playwright: lướt qua trang {url} để minh hoạ giao diện "
                    "trang sản phẩm. Chỉ dùng nội bộ (demo), chưa xác nhận quyền công khai."
                ),
            }
        ]
        (work / PERMITTED_FILE).write_text(
            json.dumps(permitted, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        _swap(work, target)
        return CaptureOutcome(target, [clip_id, shot_id], duration)
    finally:
        shutil.rmtree(raw, ignore_errors=True)
        shutil.rmtree(work, ignore_errors=True)  # còn tồn tại khi lỗi; sau `_swap` thì đã đổi tên


def _parent(target: Path) -> Path:
    target.parent.mkdir(parents=True, exist_ok=True)
    return target.parent


def _swap(work: Path, target: Path) -> None:
    if target.exists():
        shutil.rmtree(target)
    work.rename(target)
