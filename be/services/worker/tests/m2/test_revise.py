"""`revise_script`: sửa kịch bản hiện tại theo yêu cầu người dùng (transport fixture)."""

from __future__ import annotations

import asyncio
from copy import deepcopy
from typing import Any

from tests.m2.test_generate import NOW, example_input, ok, valid_script
from tests.m2.test_repair import long_script
from worker.m1.llm import LLM, LLMSettings
from worker.m1.llm.fixture import FixtureTransport
from worker.m2.generate import M2Settings, ScriptResult, narration_syllables, revise_script


async def _no_sleep(_: float) -> None:
    return None


def revise(
    responses: list[dict[str, Any]],
    current: dict[str, Any],
    instruction: str = "Làm câu mở đầu mạnh hơn",
    inp: dict[str, Any] | None = None,
) -> tuple[ScriptResult, FixtureTransport]:
    transport = FixtureTransport(responses)
    llm = LLM(transport, LLMSettings(provider="fixture"), sleep=_no_sleep, now=lambda: NOW)
    res = asyncio.run(
        revise_script(
            inp or example_input(),
            llm,
            current,
            instruction,
            settings=M2Settings(syllables_per_s=3.75),
        )
    )
    return res, transport


def padded(n: int) -> dict[str, Any]:
    doc = valid_script()
    seg = doc["scenes"][1]["narration_segments"][0]
    seg["text"] += " " + " ".join(["ý"] * (n - narration_syllables(doc)))
    return doc


def test_revision_uses_current_script_pkb_and_instruction() -> None:
    current = long_script()
    current["estimated_duration_s"] = 98765.4  # trường worker: không đưa vào prompt/kiểm lại
    edited = long_script()
    edited["scenes"][1]["narration_segments"][0]["text"] += " Thử ngay hôm nay."
    res, transport = revise([ok(edited)], current, "Bỏ tiếng Anh, thêm câu kêu gọi")
    assert res.status == "completed", res.errors
    assert len(transport.calls) == 1
    system = transport.calls[0]["system"]
    assert "Bỏ tiếng Anh, thêm câu kêu gọi" in system  # yêu cầu đi vào feedback
    assert "98765.4" not in system  # estimate cũ không lẫn vào bản cần sửa
    assert "{{" not in system
    assert res.data is not None and res.data["scenes"] == edited["scenes"]
    assert res.data["estimated_duration_s"] == round(narration_syllables(edited) / 3.75, 1)
    assert [i["step"] for i in res.cost_breakdown["items"]] == ["revise_script"]
    assert res.stages["final"]["from"] == "revise"
    assert res.stages["instruction"] == "Bỏ tiếng Anh, thêm câu kêu gọi"
    assert "revise_unchanged" not in " ".join(res.warnings)


def test_unchanged_script_is_warned_not_failed() -> None:
    res, _ = revise([ok(long_script())], long_script())
    assert res.status == "completed"
    assert any(w.startswith("revise_unchanged") for w in res.warnings)


def test_follow_up_call_when_revision_is_too_short() -> None:
    # Bản sửa đầu chỉ ~51 âm tiết (quá ngắn): gọi thêm một lượt, vẫn kèm yêu cầu.
    res, transport = revise([ok(valid_script()), ok(long_script())], long_script(), "Rút gọn")
    assert res.status == "completed" and len(transport.calls) == 2
    assert "Rút gọn" in transport.calls[1]["system"]
    assert "âm tiết" in transport.calls[1]["system"]  # feedback độ dài của lượt sau
    assert res.data is not None and res.data["scenes"] == long_script()["scenes"]
    assert [i["step"] for i in res.cost_breakdown["items"]] == ["revise_script"] * 2


def test_too_short_after_all_rounds_is_length_error() -> None:
    # 30 âm tiết ≈ 8 s: ngoài 25–45 s sau mọi lượt sửa → không lưu.
    short = padded(60)
    res, transport = revise([ok(short)] * 3, long_script())
    assert res.status == "failed" and res.error_code == "m2_length_out_of_range"
    assert len(transport.calls) == 3  # 1 + max_length_repairs (2)
    assert res.data is None


def test_invalid_revision_is_retried_with_validator_feedback() -> None:
    bad = long_script()
    bad["scenes"][1]["claims"][0]["fact_refs"][0]["field_path"] = "features[99]"
    res, transport = revise([ok(bad), ok(long_script())], long_script())
    assert res.status == "completed", res.errors
    assert len(transport.calls) == 2
    assert "features[99]" in transport.calls[1]["system"]


def test_always_invalid_revision_fails_with_invalid_output() -> None:
    bad = long_script()
    bad["scenes"][1]["claims"][0]["fact_refs"][0]["field_path"] = "features[99]"
    res, _ = revise([ok(deepcopy(bad))] * 3, long_script())
    assert res.status == "failed" and res.error_code == "llm_invalid_output"
    assert res.raw_output == bad


def test_bad_input_does_not_call_llm() -> None:
    inp = example_input()
    inp["permitted_assets"].append(deepcopy(inp["permitted_assets"][0]))  # asset trùng id
    res, transport = revise([ok(long_script())], long_script(), inp=inp)
    assert res.error_code == "m2_input_invalid" and transport.calls == []
