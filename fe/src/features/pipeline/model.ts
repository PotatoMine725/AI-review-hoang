// Hàm thuần cho trang pipeline thật (không import module khác để test bằng node --test).
type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value : "");
/** Trường PKB có thể là chuỗi hoặc `{ value, origin, evidence, source_id }` (kèm nguồn). */
const field = (value: unknown) => (isObject(value) ? text(value.value) : text(value));
const objects = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);

export function summarizePkb(data: unknown) {
  const root = isObject(data) ? data : {};
  const identity = isObject(root.identity) ? root.identity : {};
  return {
    name: field(identity.name) || field(identity.brand_name),
    tagline: field(identity.tagline),
    description: field(identity.description),
    usp: objects(root.usp).map(item => field(item.text)).filter(Boolean),
    features: objects(root.features).map(item => field(item.name)).filter(Boolean),
  };
}

export function summarizeScript(content: unknown) {
  const root = isObject(content) ? content : {};
  const concept = isObject(root.concept) ? root.concept : {};
  const hook = isObject(root.hook) ? root.hook : {};
  const cta = isObject(root.cta) ? root.cta : {};
  return {
    title: text(concept.title),
    hook: text(hook.text),
    cta: text(cta.text),
    durationS: typeof root.estimated_duration_s === "number" ? root.estimated_duration_s : null,
    scenes: objects(root.scenes).map(scene => ({
      id: text(scene.scene_id), role: text(scene.role),
      narration: objects(scene.narration_segments).map(segment => text(segment.text)).filter(Boolean).join(" "),
    })),
  };
}

/** Gợi ý chỉnh sửa nhanh ở bước Kịch bản (bấm để điền vào ô yêu cầu). */
export const REVISE_SUGGESTIONS = ["Làm câu mở đầu mạnh hơn", "Bỏ từ tiếng Anh không cần thiết", "Nói ngắn gọn, dễ hiểu hơn", "Giọng thân thiện, gần gũi hơn", "Nhấn mạnh lợi ích chính"];
export const MAX_INSTRUCTION = 1000;

/** Yêu cầu đã dùng để tạo một bản kịch bản (worker lưu ở `report.revise`); bản viết mới thì null. */
export function reviseInfo(report: unknown): { instruction: string; from: number | null } | null {
  const revise = isObject(report) && isObject(report.revise) ? report.revise : null;
  const instruction = revise ? text(revise.instruction) : "";
  if (!revise || !instruction) return null;
  return { instruction, from: typeof revise.from_revision === "number" ? revise.from_revision : null };
}

export const ACTIVE_JOB = ["queued", "running"];
export const isActiveJob = (job: { status: string }) => ACTIVE_JOB.includes(job.status);

export function newKey(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** `permitted_assets` tạm do người dùng dán vào cho tới khi BE có bảng assets. Rỗng = không gửi, worker dùng WORKER_PERMITTED_ASSETS. */
export function parseAssets(raw: string): Json[] {
  if (!raw.trim()) return [];
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error("permitted_assets không phải JSON hợp lệ."); }
  if (!Array.isArray(value) || value.some(item => !isObject(item))) throw new Error("permitted_assets phải là mảng các object.");
  return value as Json[];
}

export type VideoChoice = { template?: string; voice?: string };

export function videoOptions({ assetsPath, mode, ratios, template, voice }: { assetsPath: string; mode: "preview" | "final"; ratios: string[] } & VideoChoice): Json {
  if (!ratios.length) throw new Error("Chọn ít nhất một tỉ lệ khung hình.");
  // Bỏ trống thì worker dùng WORKER_ASSETS_PATH của máy render.
  return { ...(assetsPath.trim() ? { assets_path: assetsPath.trim() } : {}), mode, ratios, ...(template ? { template } : {}), ...(voice ? { voice } : {}) };
}

/** "Hải Đăng" → "hai-dang": dùng trong render_profile (ASCII, ngắn). */
export function slug(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** DB chỉ cho 1 video chưa lỗi cho mỗi (revision, render_profile), nên profile gồm chế độ + tỉ lệ + template + giọng để dựng lại bản khác cùng kịch bản. */
export function renderProfile(mode: "preview" | "final", ratios: string[], { template, voice }: VideoChoice = {}): string {
  const parts = [mode, [...ratios].sort().map(ratio => ratio.replace(":", "x")).join("+")];
  if (template || voice) parts.push(template ? slug(template) : "mac-dinh");
  if (voice) parts.push(slug(voice));
  return parts.join("-").slice(0, 100);
}

/** Clip mẫu 3 s (9:16, không tiếng) trong `public/templates/<id>.mp4|.jpg`; template chưa có clip thì chỉ hiện chữ. */
export const TEMPLATE_PREVIEWS = new Set(["nhip-nhanh", "toi-gian", "dem-nguoc", "pixel", "hoat-hinh", "ban-tin", "neon", "kinh-mo", "chia-doi"]);

/** Clip mẫu tĩnh của từng giọng, sinh bằng be/spikes/p1-tts-vi/vieneu/gen_voice_samples.py. */
export const voiceSampleUrl = (voiceId: string) => `/voices/${slug(voiceId)}.mp3`;

export const voiceLabel = (voice: { id: string; gender: string; region: string; style: string }) =>
  `${voice.id} · ${voice.gender === "female" ? "Nữ" : "Nam"} · ${voice.region} · ${voice.style}`;

export const jobLabels: Record<string, string> = { queued: "Đang chờ", running: "Đang chạy", completed: "Hoàn tất", failed: "Lỗi" };
export const reviewLabels: Record<string, string> = { draft: "Bản nháp", in_review: "Chờ duyệt", approved: "Đã duyệt", rejected: "Bị từ chối" };

/** Bốn bước của một dự án; bước hiện tại suy ra từ dữ liệu (không lưu state riêng) nên tải lại trang vẫn đúng. */
export const STEP_LABELS = ["Sản phẩm", "Kịch bản", "Phong cách", "Video"] as const;
export type StepIndex = 0 | 1 | 2 | 3;

export type ProjectSnapshot = {
  crawl?: { status: string } | null;      // job crawl mới nhất
  pkbStatus?: string | null;               // PKB mới nhất
  scriptStatus?: string | null;            // kịch bản mới nhất
  videos: { status: string }[];            // mọi job video của sản phẩm
};
export type ProjectStatus = { step: StepIndex; label: string; tone: "progress" | "action" | "done" | "error" };

/** PKB mới nhất phải được xác nhận, rồi tới kịch bản mới nhất, rồi mới dựng video. */
export function projectStatus(snapshot: ProjectSnapshot): ProjectStatus {
  const { crawl, pkbStatus, scriptStatus, videos } = snapshot;
  if (pkbStatus !== "approved") {
    if (crawl && isActiveJob(crawl)) return { step: 0, label: "Đang phân tích sản phẩm", tone: "progress" };
    if (!pkbStatus) return crawl?.status === "failed" ? { step: 0, label: "Phân tích lỗi", tone: "error" } : { step: 0, label: "Chưa phân tích", tone: "action" };
    return { step: 0, label: pkbStatus === "rejected" ? "Cần phân tích lại" : "Chờ xác nhận thông tin", tone: "action" };
  }
  if (scriptStatus !== "approved") return { step: 1, label: scriptStatus ? (scriptStatus === "rejected" ? "Cần viết lại kịch bản" : "Chờ xác nhận kịch bản") : "Cần tạo kịch bản", tone: "action" };
  if (videos.some(isActiveJob)) return { step: 3, label: "Đang dựng video", tone: "progress" };
  if (videos.some(video => video.status === "completed")) return { step: 3, label: "Đã có video", tone: "done" };
  if (videos.length) return { step: 3, label: "Dựng video lỗi", tone: "error" };
  return { step: 2, label: "Chọn phong cách", tone: "action" };
}

export function hostOf(url: string): string {
  try { return new URL(url).host.replace(/^www\./, ""); } catch { return url; }
}

/** Tên hiển thị của dự án: tên trong PKB, rồi tên sản phẩm, rồi tên miền. */
export const projectTitle = (product: { name: string | null; website_url: string }, pkbName?: string) => pkbName || product.name || hostOf(product.website_url);

export type VideoSettings = { mode: "preview" | "final"; ratios: string[] };
export const RATIO_OPTIONS = [{ id: "9:16", label: "Dọc 9:16", hint: "TikTok, Reels, Shorts" }, { id: "16:9", label: "Ngang 16:9", hint: "YouTube, website" }];

/** Template đã chọn, đọc ngược từ `render_profile` (xem renderProfile); chỉ nhận template có ảnh mẫu. */
export function templateOfProfile(profile: string | null | undefined): string | null {
  if (!profile) return null;
  const parts = `-${profile}-`;
  return [...TEMPLATE_PREVIEWS].find(id => parts.includes(`-${id}-`)) ?? null;
}
