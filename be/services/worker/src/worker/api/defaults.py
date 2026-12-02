"""Giá trị mặc định cho thứ trình duyệt không biết: `assets_path` và `permitted_assets` (#132).

Request có gửi thì dùng đúng giá trị đó. Không gửi thì đọc từ cấu hình của worker
(`WORKER_ASSETS_PATH`, `WORKER_PERMITTED_ASSETS_PATH`). Dài hạn thay bằng bảng `assets`.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from worker.api.errors import ApiError
from worker.settings import Settings


def video_options(options: dict[str, Any], settings: Settings) -> dict[str, Any]:
    """`options` của job video, điền `assets_path` từ cấu hình khi request bỏ trống."""
    if options.get("assets_path") or not settings.assets_path:
        return options
    return {**options, "assets_path": str(Path(settings.assets_path).expanduser())}


def permitted_assets(
    given: list[dict[str, Any]], product_id: str, settings: Settings
) -> list[dict[str, Any]]:
    """`given` nếu request có gửi; không thì đọc file cấu hình, tự điền `product_id` còn thiếu."""
    if given or not settings.permitted_assets_path:
        return given
    path = Path(settings.permitted_assets_path).expanduser()
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as e:
        raise ApiError(503, f"WORKER_PERMITTED_ASSETS_PATH không đọc được ({path}): {e}") from e
    if not isinstance(data, list) or not all(isinstance(a, dict) for a in data):
        raise ApiError(503, f"{path} phải là mảng các object (permitted_assets)")
    return [{**a, "product_id": a.get("product_id") or product_id} for a in data]
