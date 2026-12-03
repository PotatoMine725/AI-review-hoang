"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ExternalLink } from "lucide-react";
import { cn } from "cn";
import { hostOf, STEP_LABELS, type StepIndex } from "@/features/pipeline/model";
import { useProject } from "./use-project";
import { AnalyzeStep, ScriptStep, StyleStep, VideoStep } from "./steps";
import { EmptyState, ErrorNote, Spinner, StatusPill } from "./ui";

export function ProjectPage({ id }: { id: string }) {
  const p = useProject(id);
  const stage = p.status.step;
  const [picked, setPicked] = useState<StepIndex | null>(null);
  const [lastStage, setLastStage] = useState(stage);
  // Khi dữ liệu đưa dự án sang bước khác thì tự chuyển theo, bỏ lựa chọn xem lại của người dùng.
  if (stage !== lastStage) { setLastStage(stage); setPicked(null); }

  const { product } = p;
  if (product === undefined) return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />Đang tải dự án…</p>;
  if (product === null) return <div className="grid gap-4"><BackLink />{p.loadError && <ErrorNote>{p.loadError}</ErrorNote>}<EmptyState icon={<ArrowLeft className="size-5" />} title="Không tìm thấy dự án">Dự án không tồn tại hoặc không thuộc tài khoản này.</EmptyState></div>;

  const view = picked ?? stage;
  const ready = { ...p, product };
  const go = (step: StepIndex) => setPicked(step);
  return <div className="grid gap-6">
    <div className="grid gap-3">
      <BackLink />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="truncate text-2xl font-semibold tracking-tight">{p.title}</h1>
          <a href={product.website_url} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">{hostOf(product.website_url)}<ExternalLink className="size-3" /></a></div>
        <StatusPill tone={p.status.tone}>{p.status.label}</StatusPill>
      </div>
    </div>
    <Stepper stage={stage} view={view} onPick={go} />
    {p.loadError && <ErrorNote>{p.loadError}</ErrorNote>}
    {view === 0 && <AnalyzeStep p={ready} go={go} />}
    {view === 1 && <ScriptStep p={ready} go={go} />}
    {view === 2 && <StyleStep p={ready} go={go} />}
    {view === 3 && <VideoStep p={ready} go={go} />}
  </div>;
}

function BackLink() {
  return <Link href="/app/projects" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Dự án</Link>;
}

/** Các bước tới `stage` bấm được để xem lại; bước sau chưa mở. */
function Stepper({ stage, view, onPick }: { stage: StepIndex; view: StepIndex; onPick: (step: StepIndex) => void }) {
  return <nav aria-label="Các bước của dự án"><ol className="flex items-center">
    {STEP_LABELS.map((label, index) => {
      const reachable = index <= stage;
      const done = index < stage;
      const current = index === view;
      return <li key={label} className={cn("flex items-center", index < 3 && "flex-1")}>
        <button type="button" disabled={!reachable} onClick={() => onPick(index as StepIndex)} aria-current={current ? "step" : undefined} className={cn("group flex items-center gap-2 rounded-lg py-1 pr-2 text-sm font-medium transition disabled:cursor-not-allowed", current ? "text-foreground" : reachable ? "text-muted-foreground hover:text-foreground" : "text-muted-foreground/50")}>
          <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold transition", current ? "bg-primary text-primary-foreground" : done ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>{done && !current ? <Check className="size-4" /> : index + 1}</span>
          <span className={cn(!current && "hidden sm:inline")}>{label}</span>
        </button>
        {index < 3 && <span aria-hidden="true" className={cn("mx-1 h-px min-w-3 flex-1", index < stage ? "bg-primary/40" : "bg-border")} />}
      </li>;
    })}
  </ol></nav>;
}
