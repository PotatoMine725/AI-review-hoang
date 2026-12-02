"""Dựng input của M2 (`p1-ac-03-input.v1-draft`) từ PKB đã duyệt.

Dùng ở hai chỗ: endpoint sinh script và runner video (kiểm lại kịch bản bằng validator M2 trước khi
dựng). Phần không suy ra được từ PKB (`permitted_assets`, `content_context`) được lưu cùng revision
trong `script_revisions.report["input"]`, nên dựng lại ra đúng input đã dùng khi sinh.
"""

from __future__ import annotations

import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any

M2_INPUT_VERSION = "p1-ac-03-input.v1-draft"


def build_m2_input(
    product_id: str,
    knowledge_version: int,
    pkb: Mapping[str, Any],
    permitted_assets: list[dict[str, Any]],
    content_context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "schema_version": M2_INPUT_VERSION,
        "product_id": product_id,
        "knowledge_version": knowledge_version,
        "approved_pkb": {
            "status": "approved",
            "schema_version": pkb["data"]["schema_version"],
            "data": pkb["data"],
            "sources": pkb["sources"],
        },
        "permitted_assets": permitted_assets,
    }
    if content_context is not None:
        out["content_context"] = content_context
    return out


def input_context(
    permitted_assets: list[dict[str, Any]], content_context: dict[str, Any] | None
) -> dict[str, Any]:
    """Phần input không suy ra được từ PKB, lưu vào `report["input"]` của revision."""
    ctx: dict[str, Any] = {"permitted_assets": permitted_assets}
    if content_context is not None:
        ctx["content_context"] = content_context
    return ctx


class DefaultAssetsError(RuntimeError):
    """File `WORKER_PERMITTED_ASSETS` không đọc được hoặc sai dạng (lỗi cấu hình của máy chủ)."""


def load_default_permitted_assets(path: str, product_id: str) -> list[dict[str, Any]]:
    """Mặc định của `permitted_assets` từ file JSON (mảng object). Trống `path` = không có tư liệu.

    File không cần `product_id`; mục nào thiếu thì điền `product_id` của product đang sinh
    (validator M2 chỉ nhận asset có đúng `product_id`). Mục không có `product_id` áp dụng cho
    mọi product: file là cấu hình của máy chủ, nên chỉ để tư liệu có quyền dùng cho mọi product.
    """
    if not path:
        return []
    try:
        items = json.loads(Path(path).expanduser().read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as e:
        raise DefaultAssetsError(f"WORKER_PERMITTED_ASSETS không đọc được ({path}): {e}") from e
    if not isinstance(items, list) or not all(isinstance(i, dict) for i in items):
        raise DefaultAssetsError(f"WORKER_PERMITTED_ASSETS phải là mảng các object ({path})")
    for i in items:
        if not all(isinstance(i.get(k), str) and i[k] for k in ("asset_id", "kind")):
            raise DefaultAssetsError(
                f"WORKER_PERMITTED_ASSETS: mỗi mục cần asset_id và kind là chuỗi ({path})"
            )
    return [{**item, "product_id": item.get("product_id") or product_id} for item in items]
