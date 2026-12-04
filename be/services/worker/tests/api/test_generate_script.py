from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.api.conftest import OWNER, SERVICE
from tests.api.fakes import PRODUCT_ID, FakeDb
from worker.api.deps import get_script_generator
from worker.api.generator import GeneratedScript, ScriptGenerationError
from worker.main import app

URL = f"/products/{PRODUCT_ID}/scripts/generate"
BODY = {"knowledge_version": 1, "idempotency_key": "exec1:script"}
PKB = {
    "status": "approved",
    "data": {"schema_version": "0.3", "identity": {}},
    "sources": [{"source_id": "src_01"}],
}


class FakeGenerator:
    def __init__(self, result: GeneratedScript | Exception | None = None) -> None:
        self.result = result or GeneratedScript(
            content={"scenes": []}, report={"ok": True}, cost_breakdown={"items": []}
        )
        self.inputs: list[dict[str, Any]] = []
        self.qa: list[list[dict[str, Any]] | None] = []

    async def __call__(
        self, m2_input: dict[str, Any], qa_feedback: list[dict[str, Any]] | None = None
    ) -> GeneratedScript:
        self.inputs.append(m2_input)
        self.qa.append(qa_feedback)
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


@pytest.fixture
def gen(client: TestClient) -> FakeGenerator:
    g = FakeGenerator()
    app.dependency_overrides[get_script_generator] = lambda: g
    return g


def test_generates_and_stores_revision(client: TestClient, db: FakeDb, gen: FakeGenerator) -> None:
    db.tables["product_knowledge"] = [PKB]
    db.rpc_results["create_script_revision"] = 3
    body = {
        **BODY,
        "parent_revision": 2,
        "permitted_assets": [{"asset_id": "a1"}],
        "content_context": {"platform": "tiktok"},
    }
    r = client.post(URL, json=body, headers=SERVICE)
    assert r.status_code == 201 and r.json() == {"revision": 3}
    m2 = gen.inputs[0]
    assert m2["approved_pkb"] == {
        "status": "approved",
        "schema_version": "0.3",
        "data": PKB["data"],
        "sources": PKB["sources"],
    }
    assert m2["permitted_assets"] == [{"asset_id": "a1"}]
    assert m2["content_context"] == {"platform": "tiktok"}
    assert m2["product_id"] == PRODUCT_ID and m2["knowledge_version"] == 1
    args = db.last("rpc:create_script_revision")
    assert args["p_content"] == {"scenes": []} and args["p_report"] == {
        "ok": True,
        # input không suy ra được từ PKB được lưu để runner video dựng lại đúng input đã dùng
        "input": {
            "permitted_assets": [{"asset_id": "a1"}],
            "content_context": {"platform": "tiktok"},
        },
    }
    assert args["p_parent_revision"] == 2 and args["p_idempotency_key"] == "exec1:script"


def test_content_context_omitted_when_absent(
    client: TestClient, db: FakeDb, gen: FakeGenerator
) -> None:
    db.tables["product_knowledge"] = [PKB]
    db.rpc_results["create_script_revision"] = 1
    client.post(URL, json=BODY, headers=SERVICE)
    assert "content_context" not in gen.inputs[0]


def test_same_key_returns_existing_without_calling_llm(
    client: TestClient, db: FakeDb, gen: FakeGenerator
) -> None:
    db.tables["script_revisions"] = [{"revision": 5}]
    r = client.post(URL, json=BODY, headers=SERVICE)
    assert r.status_code == 200 and r.json() == {"revision": 5}
    assert gen.inputs == []
    filters = db.last("select:script_revisions")["filters"]
    assert filters == {"product_id": f"eq.{PRODUCT_ID}", "idempotency_key": "eq.exec1:script"}


def test_unapproved_pkb_is_422(client: TestClient, db: FakeDb, gen: FakeGenerator) -> None:
    db.tables["product_knowledge"] = [{**PKB, "status": "draft"}]
    r = client.post(URL, json=BODY, headers=SERVICE)
    assert r.status_code == 422 and gen.inputs == []


def test_missing_pkb_is_404(client: TestClient, gen: FakeGenerator) -> None:
    assert client.post(URL, json=BODY, headers=SERVICE).status_code == 404


def test_generator_not_configured_is_503(client: TestClient, db: FakeDb) -> None:
    app.dependency_overrides.pop(get_script_generator, None)
    r = client.post(URL, json=BODY, headers=SERVICE)
    assert r.status_code == 503 and "M2" in r.json()["detail"]


@pytest.mark.parametrize(
    ("error", "status"),
    [
        (ScriptGenerationError("llm_quota", retryable=True), 502),
        (ScriptGenerationError("validator: thiếu fact_refs", invalid=True), 422),
    ],
)
def test_generator_errors_map_to_http(
    client: TestClient, db: FakeDb, gen: FakeGenerator, error: Exception, status: int
) -> None:
    db.tables["product_knowledge"] = [PKB]
    gen.result = error
    r = client.post(URL, json=BODY, headers=SERVICE)
    assert r.status_code == status and "sinh script thất bại" in r.json()["detail"]
    assert not [k for k, _ in db.calls if k == "rpc:create_script_revision"]


def test_requires_login_or_service_token(client: TestClient, gen: FakeGenerator) -> None:
    assert client.post(URL, json=BODY).status_code == 401
    assert client.post(URL, json=BODY, headers={"Authorization": "Bearer sai"}).status_code == 401
    # Owner đã đăng nhập nhưng không sở hữu product (RLS không trả dòng) thì 404.
    assert client.post(URL, json=BODY, headers=OWNER).status_code == 404


def test_rejects_unknown_fields(client: TestClient, gen: FakeGenerator) -> None:
    r = client.post(URL, json={**BODY, "approved_pkb": {}}, headers=SERVICE)
    assert r.status_code == 422


def test_qa_feedback_is_passed_to_generator(
    client: TestClient, db: FakeDb, gen: FakeGenerator
) -> None:
    db.tables["product_knowledge"] = [PKB]
    db.rpc_results["create_script_revision"] = 4
    qa = [{"message": "Cảnh s03 nói Word nhưng hình là đánh số trang", "scene_id": "s03"}]
    r = client.post(URL, json={**BODY, "parent_revision": 3, "qa_feedback": qa}, headers=SERVICE)
    assert r.status_code == 201
    assert gen.qa == [qa]
    assert "qa_feedback" not in gen.inputs[0]  # không lẫn vào input M2


def test_no_qa_feedback_passes_none(client: TestClient, db: FakeDb, gen: FakeGenerator) -> None:
    db.tables["product_knowledge"] = [PKB]
    db.rpc_results["create_script_revision"] = 1
    client.post(URL, json=BODY, headers=SERVICE)
    assert gen.qa == [None]


@pytest.mark.parametrize("bad", [[{"message": ""}], [{"message": "x", "source": "qa"}], [{}]])
def test_invalid_qa_feedback_is_422(client: TestClient, gen: FakeGenerator, bad: list) -> None:
    r = client.post(URL, json={**BODY, "qa_feedback": bad}, headers=SERVICE)
    assert r.status_code == 422


def _use_default_assets(client: TestClient, path: str) -> None:
    from worker.api.deps import get_settings

    base = app.dependency_overrides[get_settings]()
    app.dependency_overrides[get_settings] = lambda: base.model_copy(
        update={"permitted_assets_path": path}
    )


def test_default_permitted_assets_when_omitted(
    client: TestClient, db: FakeDb, gen: FakeGenerator, tmp_path: Any
) -> None:
    f = tmp_path / "pa.json"
    f.write_text('[{"asset_id": "a1", "kind": "screen_recording"}]', encoding="utf-8")
    _use_default_assets(client, str(f))
    db.tables["product_knowledge"] = [PKB]
    db.rpc_results["create_script_revision"] = 1
    assert client.post(URL, json=BODY, headers=SERVICE).status_code == 201
    expected = [{"asset_id": "a1", "kind": "screen_recording", "product_id": PRODUCT_ID}]
    assert gen.inputs[0]["permitted_assets"] == expected
    # lưu cùng revision để runner video kiểm lại đúng input đã dùng
    saved = db.last("rpc:create_script_revision")["p_report"]["input"]
    assert saved["permitted_assets"] == expected


def _use_product_assets(client: TestClient, root: Any) -> None:
    from worker.api.deps import get_settings

    base = app.dependency_overrides[get_settings]()
    app.dependency_overrides[get_settings] = lambda: base.model_copy(
        update={"product_assets_dir": str(root)}
    )


def test_own_captured_assets_replace_global_default(
    client: TestClient, db: FakeDb, gen: FakeGenerator, tmp_path: Any
) -> None:
    """Sản phẩm đã có bộ tự quay thì chỉ dùng bộ đó, không trộn file chung (tránh lẫn sản phẩm)."""
    glob = tmp_path / "pa.json"
    glob.write_text('[{"asset_id": "pdfcraft-clip", "kind": "screen_recording"}]', encoding="utf-8")
    _use_default_assets(client, str(glob))
    own = tmp_path / "pa-root" / PRODUCT_ID
    own.mkdir(parents=True)
    (own / "permitted_assets.json").write_text(
        '[{"asset_id": "tour-x", "kind": "screen_recording"}]', encoding="utf-8"
    )
    _use_product_assets(client, tmp_path / "pa-root")
    db.tables["product_knowledge"] = [PKB]
    db.rpc_results["create_script_revision"] = 1
    assert client.post(URL, json=BODY, headers=SERVICE).status_code == 201
    assert gen.inputs[0]["permitted_assets"] == [
        {"asset_id": "tour-x", "kind": "screen_recording", "product_id": PRODUCT_ID}
    ]


def test_global_default_used_when_product_has_no_captured_assets(
    client: TestClient, db: FakeDb, gen: FakeGenerator, tmp_path: Any
) -> None:
    glob = tmp_path / "pa.json"
    glob.write_text('[{"asset_id": "a1", "kind": "screenshot"}]', encoding="utf-8")
    _use_default_assets(client, str(glob))
    _use_product_assets(client, tmp_path / "empty-root")
    db.tables["product_knowledge"] = [PKB]
    db.rpc_results["create_script_revision"] = 1
    assert client.post(URL, json=BODY, headers=SERVICE).status_code == 201
    assert gen.inputs[0]["permitted_assets"] == [
        {"asset_id": "a1", "kind": "screenshot", "product_id": PRODUCT_ID}
    ]


def test_explicit_permitted_assets_override_default(
    client: TestClient, db: FakeDb, gen: FakeGenerator, tmp_path: Any
) -> None:
    f = tmp_path / "pa.json"
    f.write_text('[{"asset_id": "a1"}]', encoding="utf-8")
    _use_default_assets(client, str(f))
    db.tables["product_knowledge"] = [PKB]
    db.rpc_results["create_script_revision"] = 1
    r = client.post(URL, json={**BODY, "permitted_assets": []}, headers=SERVICE)
    assert r.status_code == 201 and gen.inputs[0]["permitted_assets"] == []


def test_no_default_configured_means_empty(
    client: TestClient, db: FakeDb, gen: FakeGenerator
) -> None:
    db.tables["product_knowledge"] = [PKB]
    db.rpc_results["create_script_revision"] = 1
    assert client.post(URL, json=BODY, headers=SERVICE).status_code == 201
    assert gen.inputs[0]["permitted_assets"] == []


@pytest.mark.parametrize(
    "content",
    [
        "not json",
        '{"asset_id": "a1"}',
        "[1]",
        '[{"asset_id": "a1"}]',
        '[{"asset_id": [], "kind": "x"}]',
    ],
)
def test_bad_default_assets_file_is_503(
    client: TestClient, db: FakeDb, gen: FakeGenerator, tmp_path: Any, content: str
) -> None:
    f = tmp_path / "pa.json"
    f.write_text(content, encoding="utf-8")
    _use_default_assets(client, str(f))
    db.tables["product_knowledge"] = [PKB]
    r = client.post(URL, json=BODY, headers=SERVICE)
    assert r.status_code == 503 and "permitted_assets" in r.json()["detail"]
    assert str(tmp_path) not in r.json()["detail"]  # không lộ đường dẫn máy chủ
    assert gen.inputs == []
