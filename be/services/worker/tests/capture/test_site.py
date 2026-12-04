"""`worker.capture`: site tour tự quay và thư mục tư liệu theo sản phẩm (giả Playwright/ffmpeg)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from worker.capture import site
from worker.capture.site import (
    CaptureError,
    capture_site,
    load_product_permitted_assets,
    product_assets_path,
    tour_script,
)
from worker.demo.recorder import ReplayResult, StepFailure
from worker.produce.assets import Asset, load_assets, scope_to_product

PRODUCT = "00000000-0000-4000-8000-0000000000a1"
URL = "https://www.aisoeasy.co/vi"


def test_tour_script_only_navigates_and_scrolls() -> None:
    script = tour_script(URL, "tour-x")
    ops = [s.op for s in script.steps]
    assert ops[0] == "goto" and set(ops) <= {"goto", "wait", "scroll"}
    assert ops.count("scroll") == site.SCROLLS
    assert script.crop == (0, 0, script.viewport.width, script.viewport.height)


def test_unrecorded_product_has_no_assets(tmp_path: Path) -> None:
    assert product_assets_path(tmp_path, PRODUCT) is None
    assert load_product_permitted_assets(tmp_path, PRODUCT) is None


@pytest.mark.parametrize("content", ["{broken", '{"a": 1}', "[1, 2]"])
def test_broken_permitted_file_counts_as_missing(tmp_path: Path, content: str) -> None:
    d = tmp_path / PRODUCT
    d.mkdir()
    (d / "permitted_assets.json").write_text(content, encoding="utf-8")
    assert load_product_permitted_assets(tmp_path, PRODUCT) is None


def fake_pipeline(monkeypatch: pytest.MonkeyPatch, *, fail: Exception | None = None) -> None:
    def replay(script: Any, *, fixtures_dir: Path, record_dir: Path, **_: Any) -> ReplayResult:
        if fail:
            raise fail
        webm = record_dir / "x.webm"
        webm.write_bytes(b"webm")
        return ReplayResult(webm=webm, start_s=1.0)

    def to_mp4(src: Path, dst: Path) -> None:
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(b"mp4")

    def extract(mp4: Path, at_s: float, jpg: Path) -> None:
        jpg.parent.mkdir(parents=True, exist_ok=True)
        jpg.write_bytes(b"jpg")

    def build_asset(_s: Any, _r: Any, duration: float, rel_path: str) -> Asset:
        return Asset.model_validate(
            {
                "kind": "clip",
                "path": rel_path,
                "crop": [0, 0, 1800, 1080],
                "parts": [{"start_s": 0.0, "end_s": duration}],
            }
        )

    monkeypatch.setattr(site, "build_asset", build_asset)
    monkeypatch.setattr(site, "replay", replay)
    monkeypatch.setattr(site, "to_mp4", to_mp4)
    monkeypatch.setattr(site, "probe_duration", lambda _p: 20.0)
    monkeypatch.setattr(site, "_extract_frame", extract)


def test_capture_writes_scoped_assets_and_internal_only_permission(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_pipeline(monkeypatch)
    out = capture_site(URL, PRODUCT, tmp_path)
    assert out.asset_ids == ["tour-aisoeasy-co", "shot-aisoeasy-co"]
    path = product_assets_path(tmp_path, PRODUCT)
    assert path is not None
    assets, _ = load_assets(path)
    assert assets.product_id == PRODUCT and assets.scene_assets == {"s01": "shot-aisoeasy-co"}
    # Khâu dựng giữ nguyên bộ này cho đúng sản phẩm, và bỏ nó cho sản phẩm khác.
    assert scope_to_product(assets, PRODUCT)[1] == []
    assert scope_to_product(assets, "other")[0].assets == {}
    permitted = load_product_permitted_assets(tmp_path, PRODUCT)
    assert permitted is not None and len(permitted) == 1
    assert permitted[0]["asset_id"] == "tour-aisoeasy-co"
    assert permitted[0]["allowed_use"] == ["internal_demo"]
    assert permitted[0]["kind"] == "screen_recording"
    assert json.loads(path.read_text(encoding="utf-8"))["product_id"] == PRODUCT
    assert (tmp_path / PRODUCT / "clips" / "tour-aisoeasy-co.mp4").is_file()
    assert (tmp_path / PRODUCT / "images" / "shot-aisoeasy-co.jpg").is_file()
    assert [p.name for p in tmp_path.iterdir()] == [PRODUCT]  # không để lại thư mục tạm


def test_failed_capture_keeps_previous_assets(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_pipeline(monkeypatch)
    capture_site(URL, PRODUCT, tmp_path)
    before = (tmp_path / PRODUCT / "assets.json").read_text(encoding="utf-8")
    fake_pipeline(monkeypatch, fail=StepFailure(0, "goto", "net::ERR_NAME_NOT_RESOLVED", None))
    with pytest.raises(CaptureError, match="không quay được"):
        capture_site("https://khong-ton-tai.invalid", PRODUCT, tmp_path)
    assert (tmp_path / PRODUCT / "assets.json").read_text(encoding="utf-8") == before
    assert [p.name for p in tmp_path.iterdir()] == [PRODUCT]


def test_recapture_replaces_instead_of_accumulating(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_pipeline(monkeypatch)
    capture_site("https://old.example.com", PRODUCT, tmp_path)
    capture_site(URL, PRODUCT, tmp_path)
    assets, _ = load_assets(tmp_path / PRODUCT / "assets.json")
    assert set(assets.assets) == {"tour-aisoeasy-co", "shot-aisoeasy-co"}  # không còn bản example
