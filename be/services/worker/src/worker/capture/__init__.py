"""Tự quay tư liệu của từng sản phẩm bằng Playwright (không dùng LLM).

Khi phân tích sản phẩm (job `crawl`), worker mở trang sản phẩm, lướt qua trang và ghi hình,
rồi lưu vào thư mục riêng của sản phẩm (`WORKER_PRODUCT_ASSETS_DIR/<product_id>/`):

- `assets.json`: bảng asset cho khâu dựng, khoá `product_id` (xem `produce.assets`);
- `permitted_assets.json`: allowlist cho M2 (`scripts/generate` dùng mặc định cho sản phẩm này).

Nhờ vậy video của sản phẩm nào chỉ dùng ảnh/clip của đúng sản phẩm đó.
"""

from worker.capture.site import (
    CaptureError,
    CaptureOutcome,
    capture_site,
    load_product_permitted_assets,
    product_assets_path,
    product_dir,
)

__all__ = [
    "CaptureError",
    "CaptureOutcome",
    "capture_site",
    "load_product_permitted_assets",
    "product_assets_path",
    "product_dir",
]
