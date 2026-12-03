from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.api.conftest import OWNER, SERVICE
from tests.api.fakes import PRODUCT_ID, FakeDb
from worker.api.deps import get_script_reviser
from worker.api.generator import GeneratedScript, ScriptGenerationError
from worker.main import app

URL = f"/products/{PRODUCT_ID}/scripts/2/revise"
BODY = {"instruction": "Làm hook mạnh hơn", "idempotency_key": "revise-1"}
PKB = {
    "status": "approved",
    "data": {"schema_version": "0.3", "identity": {}},
    "sources": [{"source_id": "src_01"}],
}
PARENT = {
    "revision": 2,
    "knowledge_version": 1,
    "content": {"scenes": ["cũ"], "estimated_duration_s": 33.0},
    "report": {"input": {"permitted_assets": [{"asset_id": "a1"}], "content_context": {"x": 1}}},
}


class FakeReviser:
    def __init__(self, result: GeneratedScript | Exception | None = None) -> None:
        self.result = result or GeneratedScript(
            content={"scenes": ["mới"]}, report={"ok": True}, cost_breakdown={"items": []}
        )
        self.calls: list[tuple[dict[str, Any], dict[str, Any], str]] = []

    async def __call__(
        self, m2_input: dict[str, Any], current: dict[str, Any], instruction: str
    ) -> GeneratedScript:
        self.calls.append((m2_input, current, instruction))
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


@pytest.fixture
def rev(client: TestClient, db: FakeDb) -> FakeReviser:
    r = FakeReviser()
    app.dependency_overrides[get_script_reviser] = lambda: r
    db.tables["product_knowledge"] = [PKB]
    db.tables["script_revisions"] = [PARENT]
    db.rpc_results["create_script_revision"] = 3
    # FakeDb không lọc theo filter: tách truy vấn idempotency (mặc định chưa có revision trùng key).
    plain = db.select

    def select(table: str, filters: Any, jwt: str | None = None) -> list[Any]:
        rows = plain(table, filters, jwt)
        if "idempotency_key" in filters:
            return [
                row for row in rows if row.get("idempotency_key") == filters["idempotency_key"][3:]
            ]
        return rows

    db.select = select  # type: ignore[method-assign]
    return r


def _select_filters(db: FakeDb) -> list[dict[str, str]]:
    return [a["filters"] for k, a in db.calls if k == "select:script_revisions"]


def test_revises_and_stores_child_revision(
    client: TestClient, db: FakeDb, rev: FakeReviser
) -> None:
    db.tables["script_revisions"] = [PARENT]
    r = client.post(URL, json=BODY, headers=SERVICE)
    assert r.status_code == 201 and r.json() == {"revision": 3}
    m2, current, instruction = rev.calls[0]
    assert current == PARENT["content"] and instruction == "Làm hook mạnh hơn"
    assert m2["permitted_assets"] == [{"asset_id": "a1"}]  # input đã lưu cùng revision
    assert m2["content_context"] == {"x": 1}
    assert m2["knowledge_version"] == 1 and m2["approved_pkb"]["data"] == PKB["data"]
    args = db.last("rpc:create_script_revision")
    assert args["p_content"] == {"scenes": ["mới"]}
    assert args["p_parent_revision"] == 2 and args["p_knowledge_version"] == 1
    assert args["p_idempotency_key"] == "revise-1"
    assert args["p_report"]["input"] == PARENT["report"]["input"]
    assert args["p_report"]["revise"] == {"instruction": "Làm hook mạnh hơn", "from_revision": 2}
    assert args["p_report"]["ok"] is True


def test_same_key_returns_existing_without_calling_llm(
    client: TestClient, db: FakeDb, rev: FakeReviser
) -> None:
    db.tables["script_revisions"] = [{"revision": 5, "idempotency_key": "revise-1"}]
    r = client.post(URL, json=BODY, headers=SERVICE)
    assert r.status_code == 200 and r.json() == {"revision": 5}
    assert rev.calls == []
    assert _select_filters(db)[0] == {
        "product_id": f"eq.{PRODUCT_ID}",
        "idempotency_key": "eq.revise-1",
    }


def test_missing_revision_is_404(client: TestClient, db: FakeDb, rev: FakeReviser) -> None:
    db.tables["script_revisions"] = []
    r = client.post(URL, json=BODY, headers=SERVICE)
    assert r.status_code == 404 and rev.calls == []


def test_unapproved_pkb_is_422(client: TestClient, db: FakeDb, rev: FakeReviser) -> None:
    db.tables["product_knowledge"] = [{**PKB, "status": "draft"}]
    r = client.post(URL, json=BODY, headers=SERVICE)
    assert r.status_code == 422 and rev.calls == []


def test_not_configured_is_503(client: TestClient, db: FakeDb) -> None:
    app.dependency_overrides.pop(get_script_reviser, None)
    r = client.post(URL, json=BODY, headers=SERVICE)
    assert r.status_code == 503 and "M2" in r.json()["detail"]


@pytest.mark.parametrize(
    ("error", "status"),
    [
        (ScriptGenerationError("llm_quota", retryable=True), 502),
        (ScriptGenerationError("m2_length_out_of_range: 8 s", invalid=True), 422),
    ],
)
def test_reviser_errors_map_to_http(
    client: TestClient, db: FakeDb, rev: FakeReviser, error: Exception, status: int
) -> None:
    rev.result = error
    r = client.post(URL, json=BODY, headers=SERVICE)
    assert r.status_code == status and "sửa script thất bại" in r.json()["detail"]
    assert not [k for k, _ in db.calls if k == "rpc:create_script_revision"]


def test_old_revision_without_saved_input_uses_defaults(
    client: TestClient, db: FakeDb, rev: FakeReviser
) -> None:
    db.tables["script_revisions"] = [{**PARENT, "report": {}}]
    assert client.post(URL, json=BODY, headers=SERVICE).status_code == 201
    assert rev.calls[0][0]["permitted_assets"] == [] and "content_context" not in rev.calls[0][0]


@pytest.mark.parametrize(
    "bad", [{"instruction": ""}, {"instruction": "   "}, {"instruction": "x" * 1001}]
)
def test_invalid_instruction_is_422(
    client: TestClient, rev: FakeReviser, bad: dict[str, str]
) -> None:
    r = client.post(URL, json={**BODY, **bad}, headers=SERVICE)
    assert r.status_code == 422 and rev.calls == []


def test_requires_login_or_service_token(client: TestClient, rev: FakeReviser) -> None:
    assert client.post(URL, json=BODY).status_code == 401
    # Owner không sở hữu product (RLS không trả dòng) thì 404.
    assert client.post(URL, json=BODY, headers=OWNER).status_code == 404
