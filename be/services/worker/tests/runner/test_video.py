import asyncio
from pathlib import Path

import pytest

from tests.runner.fakes import (
    PRODUCT,
    FakeCrawl,
    FakeVideo,
    JobsDb,
    approved_pkb,
    approved_script,
    job,
    video_job,
)
from worker.runner.runner import JobRunner
from worker.runner.steps import StepError
from worker.settings import Settings


def make(
    tmp_path: Path, db: JobsDb, video: FakeVideo, crawl: FakeCrawl | None = None, **s: object
) -> JobRunner:
    s.setdefault("product_assets_dir", str(tmp_path / "product-assets"))
    settings = Settings(video_store_dir=str(tmp_path / "videos"), **s)  # type: ignore[arg-type]
    return JobRunner(db, settings, crawl, video=video)


def setup(tmp_path: Path, **over: object) -> tuple[JobsDb, Path]:
    assets = tmp_path / "assets.json"
    assets.write_text("{}", encoding="utf-8")
    snapshot = {"options": {"assets_path": str(assets), **over}}  # type: ignore[dict-item]
    db = JobsDb(video_job(input_snapshot=snapshot))
    db.tables = {"script_revisions": [approved_script()], "product_knowledge": [approved_pkb()]}
    return db, assets


def run(runner: JobRunner) -> bool:
    return asyncio.run(runner.run_once())


def test_video_job_builds_input_from_approved_pkb_and_completes(tmp_path: Path) -> None:
    db, assets = setup(tmp_path, mode="final", ratios=["9:16"])
    video = FakeVideo()
    assert run(make(tmp_path, db, video)) is True
    j = db.by_id("v1")
    assert j["status"] == "completed" and j["error"] is None
    assert j["result_manifest"] == {
        "status": "completed",
        "outputs": [],
        "assets": {"source": "job_options", "path": str(assets)},
    }
    (req,) = video.requests
    assert req.script == {"scenes": [{"scene_id": "s01"}]}
    assert req.assets_path == assets and req.mode == "final" and req.ratios == ("9:16",)
    assert req.out_dir == tmp_path / "videos" / "v1"
    # input dựng lại đúng thứ đã dùng khi sinh: PKB đã duyệt + permitted_assets/context đã lưu
    assert req.m2_input["permitted_assets"] == [{"asset_id": "a1"}]
    assert req.m2_input["content_context"] == {"x": 1}
    assert req.m2_input["knowledge_version"] == 1
    assert req.m2_input["approved_pkb"]["data"]["identity"] == {"name": "X"}


def test_relative_video_dir_and_assets_become_absolute(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db, assets = setup(tmp_path)
    monkeypatch.chdir(tmp_path)
    db.jobs[0]["input_snapshot"]["options"]["assets_path"] = "assets.json"
    runner = JobRunner(db, Settings(video_store_dir="./videos"), None, video=(video := FakeVideo()))
    assert run(runner) is True
    (req,) = video.requests
    assert req.out_dir.is_absolute() and req.out_dir.name == "v1"
    assert req.assets_path.is_absolute() and req.assets_path.name == assets.name


def own_assets(tmp_path: Path) -> Path:
    own = tmp_path / "product-assets" / PRODUCT / "assets.json"
    own.parent.mkdir(parents=True)
    own.write_text("{}", encoding="utf-8")
    return own


def test_product_own_assets_win_over_job_options(tmp_path: Path) -> None:
    """assets_path cũ (vd. của sản phẩm khác) không được thắng tư liệu tự quay."""
    db, _ = setup(tmp_path)
    own = own_assets(tmp_path)
    video = FakeVideo()
    assert run(make(tmp_path, db, video)) is True
    (req,) = video.requests
    assert req.assets_path == own
    manifest = db.by_id("v1")["result_manifest"]
    assert manifest["assets"] == {"source": "product", "path": str(own)}


def test_machine_default_assets_used_when_job_has_none(tmp_path: Path) -> None:
    default = tmp_path / "default.json"
    default.write_text("{}", encoding="utf-8")
    db = JobsDb(video_job(input_snapshot={"options": {}}))
    db.tables = {"script_revisions": [approved_script()], "product_knowledge": [approved_pkb()]}
    video = FakeVideo()
    assert run(make(tmp_path, db, video, assets_path=str(default))) is True
    assert db.by_id("v1")["result_manifest"]["assets"]["source"] == "machine_default"


def test_defaults_are_preview_and_both_ratios(tmp_path: Path) -> None:
    db, _ = setup(tmp_path)
    video = FakeVideo()
    run(make(tmp_path, db, video))
    assert video.requests[0].mode == "preview"
    assert video.requests[0].ratios == ("16:9", "9:16")


@pytest.mark.parametrize(
    ("script", "pkb", "options", "needle"),
    [
        ({"status": "in_review"}, {}, {}, "chưa được duyệt"),
        ({"knowledge_version": 5}, {}, {}, "PKB v5"),
        ({}, {"status": "draft"}, {}, "PKB version 1 chưa được duyệt"),
        ({"report": {}}, {}, {}, "permitted_assets"),
        ({}, {}, {"mode": "fast"}, "options.mode"),
        ({}, {}, {"ratios": ["1:1"]}, "options.ratios"),
        ({}, {}, {"ratios": []}, "options.ratios"),
        ({}, {}, {"ratios": ["16:9", "16:9"]}, "options.ratios"),
    ],
)
def test_bad_inputs_fail_without_rendering(
    tmp_path: Path, script: dict, pkb: dict, options: dict, needle: str
) -> None:
    db, _ = setup(tmp_path, **options)
    db.tables = {
        "script_revisions": [approved_script(**script)],
        "product_knowledge": [approved_pkb(**pkb)],
    }
    video = FakeVideo()
    run(make(tmp_path, db, video))
    j = db.by_id("v1")
    assert j["status"] == "failed" and needle in j["error"]
    assert video.requests == []


def test_missing_assets_path_or_file_fails(tmp_path: Path) -> None:
    db = JobsDb(video_job(input_snapshot={"options": {}}))
    run(make(tmp_path, db, FakeVideo()))
    assert "assets_path" in db.by_id("v1")["error"]

    db = JobsDb(video_job(input_snapshot={"options": {"assets_path": str(tmp_path / "no.json")}}))
    run(make(tmp_path, db, FakeVideo()))
    assert "không có trên máy render" in db.by_id("v1")["error"]


def test_missing_script_revision_row_fails(tmp_path: Path) -> None:
    db, _ = setup(tmp_path)
    db.tables["script_revisions"] = []
    run(make(tmp_path, db, FakeVideo()))
    assert "không tìm thấy script revision 2" in db.by_id("v1")["error"]


def test_step_error_marks_job_failed_without_retry(tmp_path: Path) -> None:
    db, _ = setup(tmp_path)
    run(make(tmp_path, db, FakeVideo(StepError("scene_unsupported: s03"))))
    j = db.by_id("v1")
    assert j["status"] == "failed" and j["error"] == "scene_unsupported: s03"
    assert j["attempts"] == 1


def test_runner_only_claims_enabled_job_types(tmp_path: Path) -> None:
    db, _ = setup(tmp_path)
    db.jobs.append(job("c1"))
    video = FakeVideo()
    crawl_only = JobRunner(db, Settings(), FakeCrawl())
    assert crawl_only._types == ["crawl"]  # noqa: SLF001
    video_only = make(tmp_path, db, video)
    assert run(video_only) is True
    assert db.by_id("v1")["status"] == "completed"
    assert db.by_id("c1")["status"] == "queued"  # job crawl không bị runner video nhận
    assert run(video_only) is False


def test_video_job_passes_template_and_voice(tmp_path: Path) -> None:
    db, _ = setup(tmp_path, template=" pixel ", voice="Mai Anh")
    video = FakeVideo()
    assert run(make(tmp_path, db, video)) is True
    (req,) = video.requests
    assert (req.template, req.voice) == ("pixel", "Mai Anh")


def test_video_job_without_choice_uses_render_defaults(tmp_path: Path) -> None:
    db, _ = setup(tmp_path)
    video = FakeVideo()
    run(make(tmp_path, db, video))
    (req,) = video.requests
    assert req.template is None and req.voice is None


@pytest.mark.parametrize("over", [{"template": 3}, {"voice": " "}])
def test_video_job_bad_choice_type_fails(tmp_path: Path, over: dict) -> None:
    db, _ = setup(tmp_path, **over)
    video = FakeVideo()
    run(make(tmp_path, db, video))
    j = db.by_id("v1")
    assert j["status"] == "failed" and "options." in j["error"] and not video.requests


def test_assets_path_defaults_to_settings(tmp_path: Path) -> None:
    db, assets = setup(tmp_path)
    db.jobs[0]["input_snapshot"]["options"].pop("assets_path")
    video = FakeVideo()
    run(make(tmp_path, db, video, assets_path=str(assets)))
    assert db.by_id("v1")["status"] == "completed"
    assert video.requests[0].assets_path == assets


def test_job_assets_path_wins_over_default(tmp_path: Path) -> None:
    db, assets = setup(tmp_path)
    video = FakeVideo()
    run(make(tmp_path, db, video, assets_path=str(tmp_path / "other.json")))
    assert db.by_id("v1")["status"] == "completed"
    assert video.requests[0].assets_path == assets


def test_explicit_empty_assets_path_is_not_replaced_by_default(tmp_path: Path) -> None:
    db, assets = setup(tmp_path, assets_path="")
    video = FakeVideo()
    run(make(tmp_path, db, video, assets_path=str(assets)))
    assert db.by_id("v1")["status"] == "failed" and video.requests == []


def test_assets_path_expands_home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("USERPROFILE", str(tmp_path))
    db, assets = setup(tmp_path, assets_path="~/assets.json")
    video = FakeVideo()
    run(make(tmp_path, db, video))
    assert video.requests[0].assets_path == assets
