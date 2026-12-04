"""Tài nguyên của sản phẩm này không được lọt sang sản phẩm khác (assets.json dùng chung)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from tests.produce.support import (
    RUN4_INPUT,
    RUN4_SCRIPT,
    FakeRunner,
    contract_run4,
    make_assets,
    make_cfg,
)
from worker.produce.assets import AssetsFile, load_assets, scope_to_product
from worker.produce.config import Limits
from worker.produce.pipeline import produce

PRODUCT = "00000000-0000-4000-8000-0000000000c1"
OTHER = "00000000-0000-4000-8000-0000000000c2"
CLIP = {
    "kind": "clip",
    "path": "a.mp4",
    "crop": [0, 0, 100, 100],
    "parts": [{"start_s": 0, "end_s": 1}],
}
IMAGE = {"kind": "image", "path": "a.jpg"}


def doc(product_id: str | None, scene_assets: dict[str, str] | None = None) -> AssetsFile:
    data: dict[str, object] = {"assets": {"clip1": CLIP, "img1": IMAGE}}
    if product_id:
        data["product_id"] = product_id
    if scene_assets:
        data["scene_assets"] = scene_assets
    return AssetsFile.model_validate(data)


def test_file_of_same_product_is_kept() -> None:
    scoped, warnings = scope_to_product(doc(PRODUCT, {"s01": "img1"}), PRODUCT)
    assert (
        warnings == []
        and scoped.scene_assets == {"s01": "img1"}
        and set(scoped.assets)
        == {
            "clip1",
            "img1",
        }
    )


def test_file_of_other_product_is_dropped_with_warning() -> None:
    scoped, warnings = scope_to_product(doc(OTHER, {"s01": "img1"}), PRODUCT)
    assert scoped.assets == {} and scoped.scene_assets == {}
    assert len(warnings) == 1 and warnings[0].startswith("assets_foreign_product_ignored")
    assert OTHER in warnings[0]


def test_unscoped_file_keeps_assets_but_not_scene_assets() -> None:
    scoped, warnings = scope_to_product(doc(None, {"s01": "img1"}), PRODUCT)
    assert set(scoped.assets) == {"clip1", "img1"} and scoped.scene_assets == {}
    assert len(warnings) == 1 and warnings[0].startswith("assets_unscoped_scene_assets_ignored")
    assert "s01" in warnings[0]


def test_unscoped_file_without_scene_assets_is_silent() -> None:
    _, warnings = scope_to_product(doc(None), PRODUCT)
    assert warnings == []


@pytest.mark.skipif(
    not (RUN4_SCRIPT.is_file() and RUN4_INPUT.is_file()), reason="thiếu dữ liệu run4 trong docs/"
)
def test_pipeline_reports_scope_warning_and_drops_foreign_hook_image(tmp_path: Path) -> None:
    path = make_assets(tmp_path)
    data = json.loads(path.read_text(encoding="utf-8"))
    run4_product = json.loads(RUN4_INPUT.read_text(encoding="utf-8"))["product_id"]
    data["product_id"] = OTHER
    path.write_text(json.dumps(data), encoding="utf-8")
    assert load_assets(path)[0].product_id == OTHER
    res = produce(
        contract_run4(tmp_path / "contract"),
        RUN4_INPUT,
        path,
        tmp_path / "out",
        cfg=make_cfg(tmp_path),
        runner=FakeRunner(),
        limits=Limits(min_total_s=40, max_total_s=45),
    )
    assert OTHER != run4_product
    # không còn asset nào của file lạ: cảnh cần clip báo thiếu thay vì dùng clip của sản phẩm khác
    assert not res.ok
    assert any(w.startswith("assets_foreign_product_ignored") for w in res.report["warnings"])
