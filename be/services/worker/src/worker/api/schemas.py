"""Request/response của API P1. Hình dạng theo `docs/specs/p1-pipeline-db-contract.md`."""

from __future__ import annotations

from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

IdempotencyKey = Field(min_length=1, max_length=200)


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ProductCreate(Strict):
    website_url: str = Field(min_length=1, max_length=2048)
    name: str | None = Field(default=None, max_length=200)


class ProductOut(BaseModel):
    id: UUID
    website_url: str
    name: str | None = None
    status: str


class CrawlRequest(Strict):
    idempotency_key: str = IdempotencyKey
    n8n_execution_id: str | None = Field(default=None, min_length=1, max_length=100)


class VideoRequest(Strict):
    pkb_version: int = Field(gt=0)
    script_revision: int = Field(gt=0)
    idempotency_key: str = IdempotencyKey
    render_profile: str | None = Field(default=None, min_length=1, max_length=100)
    n8n_execution_id: str | None = Field(default=None, min_length=1, max_length=100)
    # Tham số render (preset, tỉ lệ, template). Chưa chốt cách chia job, nên để tự do.
    options: dict[str, Any] = {}


class JobCreated(BaseModel):
    job_id: UUID


class JobPatch(Strict):
    """Worker/n8n cập nhật job. Chuyển trạng thái sai bị DB từ chối (409)."""

    status: Literal["queued", "running", "completed", "failed"] | None = None
    error: str | None = Field(default=None, max_length=2000)
    attempts: int | None = Field(default=None, ge=0)
    pkb_version: int | None = Field(default=None, gt=0)
    result_manifest: dict[str, Any] | None = None
    n8n_execution_id: str | None = Field(default=None, min_length=1, max_length=100)
    cost_breakdown: dict[str, Any] | None = None


class PkbCreate(Strict):
    data: dict[str, Any]
    sources: list[dict[str, Any]]


class VersionCreated(BaseModel):
    version: int


class ScriptCreate(Strict):
    knowledge_version: int = Field(gt=0)
    content: dict[str, Any]
    idempotency_key: str = IdempotencyKey
    parent_revision: int | None = Field(default=None, gt=0)
    report: dict[str, Any] = {}
    cost_breakdown: dict[str, Any] = {}


class QaFeedback(Strict):
    """Một góp ý QA cụ thể cho lượt sửa (vd. lỗi lời–hình). Chỉ người/QA gửi, không tự sinh."""

    message: str = Field(min_length=1, max_length=1000, pattern=r"\S")
    scene_id: str | None = Field(default=None, max_length=50)
    segment_id: str | None = Field(default=None, max_length=50)
    path: str | None = Field(default=None, max_length=200)


class ScriptGenerate(Strict):
    """Yêu cầu sinh script từ PKB đã duyệt. Tư liệu (`permitted_assets`) do BE/n8n truyền vào."""

    knowledge_version: int = Field(gt=0)
    idempotency_key: str = IdempotencyKey
    parent_revision: int | None = Field(default=None, gt=0)
    # Tư liệu có quyền dùng (asset_id, product_id, kind, allowed_use, rights_basis). Bảng assets
    # chưa có, nên tạm truyền trong request; M2 chỉ được trả về asset_id có trong danh sách này.
    permitted_assets: list[dict[str, Any]] = []
    # Tuỳ chọn: video_description, platform, intent, audience, approved/forbidden_claims, cta.
    content_context: dict[str, Any] | None = None
    # Góp ý QA cho lượt sinh này (kèm `parent_revision` khi sửa từ revision trước). Có góp ý thì
    # M2 dùng đúng một lượt sửa theo các góp ý đó.
    qa_feedback: list[QaFeedback] = Field(default=[], max_length=20)


class ScriptRevise(Strict):
    """Yêu cầu chỉnh sửa một revision đã có bằng văn bản tự do (vd. "làm hook mạnh hơn")."""

    instruction: str = Field(min_length=1, max_length=1000, pattern=r"\S")
    idempotency_key: str = IdempotencyKey


class RevisionCreated(BaseModel):
    revision: int


class Review(Strict):
    decision: Literal["submit", "approve", "reject"]
    note: str | None = Field(default=None, max_length=1000)


class ReviewOut(BaseModel):
    status: str
