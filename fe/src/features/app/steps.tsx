"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronDown, ExternalLink, Film, MessageSquarePlus, PenLine, Play, RefreshCw, Sparkles, Square, Wand2 } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { worker } from "@/lib/api/worker-client";
import { WorkerApiError, type Job, type RenderCatalog } from "@/lib/api/worker";
import { isActiveJob, jobLabels, MAX_INSTRUCTION, newKey, parseAssets, RATIO_OPTIONS, renderProfile, REVISE_SUGGESTIONS, reviewLabels, reviseInfo, summarizePkb, summarizeScript, TEMPLATE_PREVIEWS, videoOptions, voiceLabel, voiceSampleUrl, type StepIndex } from "@/features/pipeline/model";
import { messageOf } from "./data";
import type { ScriptRow } from "@/lib/api/pipeline-data";
import type { ProjectState } from "./use-project";
import { CHOICE_DEFAULT, CHOICE_KEY, TECH_DEFAULT, TECH_KEY, useStored } from "./use-stored";
import { card, dateTime, ErrorNote, Spinner, StatusPill } from "./ui";
import { JobViewer, outputsOf } from "./video-viewer";

type Props = { p: ProjectState & { product: NonNullable<ProjectState["product"]> }; go: (step: StepIndex) => void };

function Panel({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <section className={`${card} p-5 sm:p-6`}><h2 className="text-lg font-semibold">{title}</h2>{hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}<div className="mt-5 grid gap-5">{children}</div></section>;
}
function Notice({ p, step }: { p: ProjectState; step: StepIndex }) {
  if (p.notice?.step !== step) return null;
  const assets = /assets_path|permitted_assets/.test(p.notice.message);
  return <div className="grid gap-1.5"><ErrorNote>{p.notice.message}</ErrorNote>{assets && <Link href="/app/settings" className="text-sm text-primary underline-offset-4 hover:underline">Mở Cài đặt → Nâng cao để khai báo tài nguyên</Link>}</div>;
}
function Working({ title, children }: { title: string; children?: ReactNode }) {
  return <div role="status" className="flex items-start gap-3 rounded-lg bg-primary/5 p-4"><Spinner className="mt-0.5 size-5 text-primary" /><div className="grid gap-1 text-sm"><p className="font-medium">{title}</p>{children && <p className="text-muted-foreground">{children}</p>}</div></div>;
}
const actions = "flex flex-wrap items-center gap-2";

/* ───────── Bước 1: sản phẩm ───────── */
export function AnalyzeStep({ p }: Props) {
  const { product, pkb, crawl, busy, act } = p;
  const crawling = !!crawl && isActiveJob(crawl);
  const recrawl = () => act(0, "crawl", () => worker.createCrawlJob(product.id, newKey("crawl")));
  const summary = pkb ? summarizePkb(pkb.data) : null;

  if (crawling) return <Panel title="Đang phân tích sản phẩm"><Working title={crawl.status === "queued" ? "Đang chờ máy xử lý…" : "Đang đọc trang và trích xuất thông tin…"}>Thường mất 1–3 phút. Bạn có thể rời trang, việc phân tích vẫn tiếp tục.</Working><Notice p={p} step={0} /></Panel>;
  if (!pkb) return <Panel title="Phân tích sản phẩm" hint="Reviewlab đọc trang sản phẩm để hiểu sản phẩm là gì, có gì nổi bật.">
    {crawl?.status === "failed" && <ErrorNote>{crawl.error || "Phân tích không thành công."}</ErrorNote>}
    <div className={actions}><Button size="lg" className="h-10 px-4" disabled={!!busy} onClick={recrawl}>{busy === "crawl" ? <Spinner /> : <Sparkles />}{crawl ? "Thử lại" : "Bắt đầu phân tích"}</Button></div>
    <Notice p={p} step={0} />
  </Panel>;
  const approved = pkb.status === "approved";
  return <Panel title="Thông tin sản phẩm" hint={approved ? "Đã xác nhận. Kịch bản sẽ được viết dựa trên thông tin này." : "Kiểm tra AI đã hiểu đúng sản phẩm chưa, rồi xác nhận để viết kịch bản."}>
    {crawl?.status === "failed" && <ErrorNote>Lần phân tích gần nhất lỗi: {crawl.error || "không rõ nguyên nhân"}. Đang hiển thị kết quả trước đó.</ErrorNote>}
    <div className="grid gap-4 rounded-lg bg-muted/50 p-4">
      <div><p className="text-lg font-semibold">{summary?.name || "(chưa có tên)"}</p>{summary?.tagline && <p className="text-sm text-muted-foreground">{summary.tagline}</p>}</div>
      {summary?.description && <p className="text-sm leading-relaxed">{summary.description}</p>}
      {!!summary?.usp.length && <div><p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Điểm nổi bật</p><ul className="grid gap-1 text-sm">{summary.usp.map(item => <li key={item} className="flex gap-2"><Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />{item}</li>)}</ul></div>}
      {!!summary?.features.length && <div><p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Tính năng</p><div className="flex flex-wrap gap-1.5">{summary.features.map(item => <span key={item} className="rounded-full border border-border bg-background px-2.5 py-0.5 text-xs">{item}</span>)}</div></div>}
      <a href={product.website_url} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">Nguồn: {product.website_url}<ExternalLink className="size-3" /></a>
    </div>
    <details className="group text-sm"><summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground"><ChevronDown className="size-4 transition group-open:rotate-180" />Xem dữ liệu đầy đủ</summary><pre className="mt-2 max-h-72 overflow-auto rounded-lg bg-muted p-3 text-xs">{JSON.stringify(pkb.data, null, 2)}</pre></details>
    {pkb.status === "rejected" && <ErrorNote>Bản thông tin này đã bị từ chối{pkb.review_note ? `: ${pkb.review_note}` : ""}. Hãy phân tích lại.</ErrorNote>}
    <Notice p={p} step={0} />
    <div className={actions}>
      {!approved && pkb.status !== "rejected" && <Button size="lg" className="h-10 px-4" disabled={!!busy} onClick={() => act(0, "pkb", async () => {
        if (pkb.status === "draft") await worker.reviewPkb(product.id, pkb.version, { decision: "submit" });
        await worker.reviewPkb(product.id, pkb.version, { decision: "approve" });
      })}>{busy === "pkb" ? <Spinner /> : <Check />}Xác nhận và tiếp tục</Button>}
      <Button variant="outline" size="lg" className="h-10 px-4" disabled={!!busy} onClick={recrawl}>{busy === "crawl" ? <Spinner /> : <RefreshCw />}Phân tích lại</Button>
    </div>
  </Panel>;
}

/* ───────── Bước 2: kịch bản ───────── */
export function ScriptStep({ p }: Props) {
  const { product, pkb, script, scripts, busy, act } = p;
  const [tech] = useStored(TECH_KEY, TECH_DEFAULT);
  const [instruction, setInstruction] = useState("");
  const revising = busy === "script-revise";
  const revise = async () => {
    if (!script || !instruction.trim()) return;
    const ok = await act(1, "script-revise", () => worker.reviseScript(product.id, script.revision, { instruction: instruction.trim(), idempotency_key: newKey("revise") }),
      cause => cause instanceof WorkerApiError && cause.status === 422 ? `AI chưa sửa được theo yêu cầu này mà vẫn đúng thông tin sản phẩm và dài 25–45 giây. Hãy thử yêu cầu khác hoặc nhẹ tay hơn. (${cause.detail.slice(0, 240)})` : undefined);
    if (ok) setInstruction("");
  };
  const generate = () => act(1, "script", async () => {
    if (!pkb) return;
    await worker.generateScript(product.id, { knowledge_version: pkb.version, idempotency_key: newKey("script"), parent_revision: script?.revision, ...(tech.assets.trim() ? { permitted_assets: parseAssets(tech.assets).map(asset => ({ ...asset, product_id: product.id })) } : {}) });
  });
  if (busy === "script") return <Panel title="Đang viết kịch bản"><Working title="AI đang viết kịch bản…">Việc này có thể mất vài phút. Hãy giữ trang này mở cho tới khi xong.</Working></Panel>;
  if (!script) return <Panel title="Kịch bản" hint="AI viết lời dẫn từng cảnh dựa trên thông tin sản phẩm đã xác nhận.">
    <Notice p={p} step={1} />
    <div className={actions}><Button size="lg" className="h-10 px-4" disabled={!!busy || pkb?.status !== "approved"} onClick={generate}><PenLine />Viết kịch bản</Button></div>
  </Panel>;
  const summary = summarizeScript(script.content);
  const approved = script.status === "approved";
  return <Panel title={summary.title || "Kịch bản"} hint={`${approved ? "Đã xác nhận" : "Bản nháp"} · bản ${script.revision}${summary.durationS !== null ? ` · khoảng ${Math.round(summary.durationS)} giây` : ""}`}>
    <div className={cn("grid gap-5 transition-opacity", revising && "opacity-50")}>
      {summary.hook && <blockquote className="rounded-lg border-l-4 border-primary bg-primary/5 px-4 py-3 text-sm"><p className="mb-0.5 text-xs font-medium uppercase tracking-wide text-primary">Câu mở đầu</p>{summary.hook}</blockquote>}
      <ol className="grid gap-3">{summary.scenes.map((scene, index) => <li key={scene.id || index} className="flex gap-3">
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">{index + 1}</span>
        <div className="min-w-0 pb-1"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{scene.role}</p><p className="text-sm leading-relaxed">{scene.narration}</p></div>
      </li>)}</ol>
      {summary.cta && <p className="rounded-lg bg-muted/60 px-4 py-3 text-sm"><span className="mr-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Lời kêu gọi</span>{summary.cta}</p>}
    </div>
    {revising && <Working title="AI đang sửa kịch bản theo yêu cầu của bạn…">Việc này có thể mất vài phút. Hãy giữ trang này mở cho tới khi xong. Bản hiện tại vẫn được giữ lại.</Working>}
    <form onSubmit={event => { event.preventDefault(); void revise(); }} className="grid gap-2 rounded-xl border border-border p-4">
      <label htmlFor="revise" className="flex items-center gap-1.5 text-sm font-medium"><MessageSquarePlus aria-hidden="true" className="size-4 text-primary" />Muốn chỉnh gì?</label>
      <p className="text-xs text-muted-foreground">Viết yêu cầu bằng lời, AI sẽ sửa kịch bản này thành một bản mới (bản cũ vẫn được giữ). Video luôn dài khoảng 25–45 giây.</p>
      <Textarea id="revise" rows={2} maxLength={MAX_INSTRUCTION} value={instruction} disabled={!!busy} onChange={event => setInstruction(event.target.value)} placeholder="Ví dụ: làm câu mở đầu mạnh hơn, bỏ từ tiếng Anh, nói ngắn gọn hơn…" />
      <div className="flex flex-wrap gap-1.5" aria-label="Gợi ý">{REVISE_SUGGESTIONS.map(item => <button key={item} type="button" disabled={!!busy} onClick={() => setInstruction(current => current.trim() ? `${current.trim().replace(/[.,;]$/, "")}; ${item.charAt(0).toLowerCase()}${item.slice(1)}` : item)} className="rounded-full border border-border bg-background px-2.5 py-0.5 text-xs text-muted-foreground transition hover:border-primary/40 hover:text-foreground disabled:opacity-60">{item}</button>)}</div>
      <div className={actions}><Button type="submit" size="lg" className="h-10 px-4" disabled={!!busy || !instruction.trim()}>{revising ? <Spinner /> : <Wand2 />}Chỉnh sửa theo yêu cầu</Button><span className="text-xs text-muted-foreground">{instruction.length}/{MAX_INSTRUCTION}</span></div>
    </form>
    {script.status === "rejected" && <ErrorNote>Kịch bản này đã bị từ chối{script.review_note ? `: ${script.review_note}` : ""}. Hãy viết lại.</ErrorNote>}
    <Notice p={p} step={1} />
    <div className={actions}>
      {!approved && script.status !== "rejected" && <Button size="lg" className="h-10 px-4" disabled={!!busy} onClick={() => act(1, "script-review", async () => {
        if (script.status === "draft") await worker.reviewScript(product.id, script.revision, { decision: "submit" });
        await worker.reviewScript(product.id, script.revision, { decision: "approve" });
      })}>{busy === "script-review" ? <Spinner /> : <Check />}Xác nhận và tiếp tục</Button>}
      <Button variant="outline" size="lg" className="h-10 px-4" disabled={!!busy || pkb?.status !== "approved"} onClick={generate}><RefreshCw />Viết lại từ đầu</Button>
    </div>
    {scripts.length > 1 && <details className="group text-sm"><summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground"><ChevronDown className="size-4 transition group-open:rotate-180" />Các phiên bản kịch bản ({scripts.length})</summary>
      <ol className="mt-3 grid gap-2">{scripts.map(row => <ScriptVersion key={row.revision} row={row} current={row.revision === script.revision} />)}</ol>
    </details>}
  </Panel>;
}

/** Một phiên bản trong lịch sử: yêu cầu đã tạo ra nó, độ dài ước tính, và nội dung khi mở ra (chỉ xem). */
function ScriptVersion({ row, current }: { row: ScriptRow; current: boolean }) {
  const summary = summarizeScript(row.content);
  const asked = reviseInfo(row.report);
  return <li><details className="rounded-lg border border-border px-3 py-2">
    <summary className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-1"><span className="font-medium">Bản {row.revision}</span>{current && <StatusPill tone="progress">Đang dùng</StatusPill>}<span className="text-xs text-muted-foreground">{reviewLabels[row.status] ?? row.status}{summary.durationS !== null ? ` · khoảng ${Math.round(summary.durationS)} giây` : ""} · {dateTime(row.created_at)}</span>
      <span className="basis-full text-xs text-muted-foreground">{asked ? <>Yêu cầu: <q>{asked.instruction}</q>{asked.from ? ` (sửa từ bản ${asked.from})` : ""}</> : row.parent_revision ? `Viết lại từ bản ${row.parent_revision}` : "Viết mới"}</span></summary>
    <div className="mt-2 grid gap-1.5 border-t border-border pt-2">{summary.hook && <p><span className="mr-2 text-xs font-medium uppercase tracking-wide text-primary">Mở đầu</span>{summary.hook}</p>}{summary.scenes.map((scene, index) => <p key={scene.id || index} className="text-muted-foreground"><span className="mr-2 text-xs font-medium uppercase tracking-wide">{scene.role}</span>{scene.narration}</p>)}</div>
  </details></li>;
}

/* ───────── Bước 3: phong cách ───────── */
export function StyleStep({ p, go }: Props) {
  const { product, script, busy, act } = p;
  const [choice, setChoice] = useStored(CHOICE_KEY, CHOICE_DEFAULT);
  const [tech] = useStored(TECH_KEY, TECH_DEFAULT);
  const [catalog, setCatalog] = useState<RenderCatalog | null>(null);
  const [catalogError, setCatalogError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    worker.getRenderCatalog(controller.signal).then(setCatalog).catch(cause => { if (!controller.signal.aborted) setCatalogError(messageOf(cause)); });
    return () => controller.abort();
  }, []);

  const mode = choice.mode ?? "preview";
  const ratios = choice.ratios?.length ? choice.ratios : RATIO_OPTIONS.map(item => item.id);
  const template = catalog && (choice.template && catalog.templates.some(item => item.id === choice.template) ? choice.template : catalog.default_template);
  const voice = catalog && (choice.voice && catalog.voices.some(item => item.id === choice.voice) ? choice.voice : catalog.default_voice);
  const rendering = p.videos.some(isActiveJob);

  async function render() {
    const picked = { template: choice.template && catalog?.templates.some(item => item.id === choice.template) ? choice.template : undefined, voice: choice.voice && catalog?.voices.some(item => item.id === choice.voice) ? choice.voice : undefined };
    const ok = await act(2, "video", async () => {
      if (!script) return;
      await worker.createVideoJob(product.id, { pkb_version: script.knowledge_version, script_revision: script.revision, idempotency_key: newKey("video"), render_profile: renderProfile(mode, ratios, picked), options: videoOptions({ assetsPath: tech.assetsPath, mode, ratios, ...picked }) });
    }, cause => cause instanceof WorkerApiError && cause.status === 409 ? "Kịch bản này đã có video với đúng lựa chọn này (chế độ, khung hình, template, giọng). Hãy đổi một lựa chọn, hoặc viết lại kịch bản." : undefined);
    if (ok) go(3);
  }
  const toggleRatio = (id: string) => { const next = ratios.includes(id) ? ratios.filter(item => item !== id) : [...ratios, id]; if (next.length) setChoice({ ...choice, ratios: next }); };

  return <Panel title="Phong cách video" hint="Chọn template, giọng đọc và khung hình. Có thể dựng nhiều bản khác nhau từ cùng một kịch bản.">
    <div className="grid gap-2">
      <h3 className="text-sm font-medium">Template</h3>
      {catalogError ? <p className="text-sm text-muted-foreground">Không tải được danh sách template ({catalogError}). Video sẽ dùng mặc định của máy dựng.</p>
        : !catalog ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />Đang tải template và giọng…</p>
        : catalog.templates.length === 0 ? <p className="text-sm text-muted-foreground">Máy dựng chưa có danh sách template, video dùng mặc định.</p>
        : <div role="radiogroup" aria-label="Template video" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {catalog.templates.map(item => <button key={item.id} type="button" role="radio" aria-checked={item.id === template} disabled={!!busy} onClick={() => setChoice({ ...choice, template: item.id })} className={cn("grid content-start gap-1.5 rounded-xl border p-2 text-left transition disabled:opacity-60", item.id === template ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/40")}>
            {TEMPLATE_PREVIEWS.has(item.id)
              ? <video src={`/templates/${item.id}.mp4`} poster={`/templates/${item.id}.jpg`} autoPlay muted loop playsInline preload="metadata" aria-hidden="true" className="aspect-[9/16] w-full rounded-lg bg-black object-cover" />
              : <span className="grid aspect-[9/16] w-full place-items-center rounded-lg bg-muted text-xs text-muted-foreground">Chưa có mẫu</span>}
            <span className="text-sm font-medium leading-tight">{item.name}</span>
            <span className="line-clamp-2 text-xs text-muted-foreground">{item.description}</span>
          </button>)}
        </div>}
    </div>

    {catalog && voice && <div className="grid gap-2">
      <label htmlFor="voice" className="text-sm font-medium">Giọng đọc</label>
      <div className="flex flex-wrap gap-2">
        <select id="voice" value={voice} disabled={!!busy} onChange={event => setChoice({ ...choice, voice: event.target.value })} className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:max-w-md">
          <optgroup label="Gợi ý">{catalog.voices.filter(item => item.featured).map(item => <option key={item.id} value={item.id}>{voiceLabel(item)}{item.id === catalog.default_voice ? " (mặc định)" : ""}</option>)}</optgroup>
          <optgroup label="Giọng khác">{catalog.voices.filter(item => !item.featured).map(item => <option key={item.id} value={item.id}>{voiceLabel(item)}{item.id === catalog.default_voice ? " (mặc định)" : ""}</option>)}</optgroup>
        </select>
        <VoicePreview key={voice} voice={voice} />
      </div>
    </div>}

    <div className="grid gap-6 sm:grid-cols-2">
      <div className="grid gap-2"><h3 className="text-sm font-medium">Khung hình</h3>
        <div className="flex flex-wrap gap-2">{RATIO_OPTIONS.map(item => <button key={item.id} type="button" role="checkbox" aria-checked={ratios.includes(item.id)} onClick={() => toggleRatio(item.id)} className={cn("grid rounded-lg border px-3 py-2 text-left text-sm transition", ratios.includes(item.id) ? "border-primary bg-primary/5" : "border-border hover:border-primary/40")}><span className="font-medium">{item.label}</span><span className="text-xs text-muted-foreground">{item.hint}</span></button>)}</div>
      </div>
      <div className="grid gap-2"><h3 className="text-sm font-medium">Chất lượng</h3>
        <div role="radiogroup" aria-label="Chất lượng" className="flex flex-wrap gap-2">{([["preview", "Bản nháp", "Dựng nhanh để xem thử"], ["final", "Bản cuối", "Chất lượng cao, lâu hơn"]] as const).map(([id, label, hint]) => <button key={id} type="button" role="radio" aria-checked={mode === id} onClick={() => setChoice({ ...choice, mode: id })} className={cn("grid rounded-lg border px-3 py-2 text-left text-sm transition", mode === id ? "border-primary bg-primary/5" : "border-border hover:border-primary/40")}><span className="font-medium">{label}</span><span className="text-xs text-muted-foreground">{hint}</span></button>)}</div>
      </div>
    </div>

    <Notice p={p} step={2} />
    {rendering && <Working title="Đang có một video được dựng">Chờ video đó xong rồi hãy dựng bản mới.</Working>}
    <div className={actions}>
      <Button size="lg" className="h-10 px-5" disabled={!!busy || rendering || !script} onClick={render}>{busy === "video" ? <><Spinner />Đang gửi…</> : <><Wand2 />Dựng video</>}</Button>
    </div>
  </Panel>;
}

/** Nghe thử clip mẫu của giọng đang chọn (public/voices/<slug>.mp3). `key` theo giọng: đổi giọng thì remount và dừng clip cũ. */
function VoicePreview({ voice }: { voice: string }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<"idle" | "playing" | "missing">("idle");
  useEffect(() => () => { audio.current?.pause(); }, []);
  function toggle() {
    if (state === "playing") { const stopped = audio.current; audio.current = null; stopped?.pause(); setState("idle"); return; }
    const player = new Audio(voiceSampleUrl(voice));
    const current = () => audio.current === player;  // bỏ qua sự kiện của player cũ đã bị dừng/thay
    player.onended = () => { if (current()) setState("idle"); };
    player.onerror = () => { if (current()) setState("missing"); };
    audio.current = player;
    setState("playing");
    player.play().catch(cause => { if (current() && !(cause instanceof DOMException && cause.name === "AbortError")) setState("missing"); });
  }
  return <Button type="button" variant="outline" size="lg" className="h-9 px-3" onClick={toggle} aria-pressed={state === "playing"}>
    {state === "playing" ? <><Square />Dừng</> : state === "missing" ? "Chưa có mẫu" : <><Play />Nghe thử</>}
  </Button>;
}

/* ───────── Bước 4: video ───────── */
export function VideoStep({ p, go }: Props) {
  const { videos } = p;
  const firstDone = videos.find(job => job.status === "completed" && outputsOf(job).length)?.id;
  return <Panel title="Video" hint="Video dựng xong sẽ xuất hiện ở đây và trong mục Video.">
    {videos.length === 0 && <p className="text-sm text-muted-foreground">Chưa có video nào.</p>}
    {videos.map(job => <VideoRow key={job.id} job={job} auto={job.id === firstDone} />)}
    <Notice p={p} step={3} />
    <div className={actions}><Button variant="outline" size="lg" className="h-10 px-4" onClick={() => go(2)}><Film />Dựng bản khác</Button></div>
  </Panel>;
}

function VideoRow({ job, auto }: { job: Job; auto: boolean }) {
  const tone = job.status === "completed" ? "done" : job.status === "failed" ? "error" : "progress";
  return <div className="grid gap-3 rounded-xl border border-border p-4">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><StatusPill tone={tone}>{jobLabels[job.status] ?? job.status}</StatusPill><span className="text-xs text-muted-foreground">{dateTime(job.created_at)} · kịch bản bản {job.script_revision}</span></div>
    {isActiveJob(job) && <p className="text-sm text-muted-foreground">Đang dựng, thường mất vài phút. Bạn có thể rời trang, video vẫn được dựng.</p>}
    {job.status === "failed" && <ErrorNote>{job.error || "Dựng video không thành công."}</ErrorNote>}
    {job.status === "completed" && <JobViewer job={job} autoLoad={auto} />}
  </div>;
}
