"use client";
import { useState } from "react";
import Link from "next/link";
import { Clapperboard, Film, Play } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Job } from "@/lib/api/worker";
import { templateOfProfile } from "@/features/pipeline/model";
import { useProjects } from "./data";
import { ago, card, EmptyState, ErrorNote, PageHeader, Spinner } from "./ui";
import { JobViewer, outputsOf } from "./video-viewer";

export function Videos() {
  const { rows, error } = useProjects();
  const [open, setOpen] = useState<{ job: Job; title: string } | null>(null);
  const items = (rows ?? []).flatMap(row => row.videos.filter(job => job.status === "completed" && outputsOf(job).length).map(job => ({ job, row })))
    .sort((a, b) => b.job.created_at.localeCompare(a.job.created_at));
  return <>
    <PageHeader title="Video" subtitle="Tất cả video đã dựng xong, từ mọi dự án." />
    {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}
    {rows === null ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />Đang tải…</p>
      : items.length === 0 ? <EmptyState icon={<Film className="size-5" />} title="Chưa có video nào">Video xuất hiện ở đây khi bạn dựng xong trong một dự án.<div className="mt-4"><Link href="/app" className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Tạo video</Link></div></EmptyState>
      : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{items.map(({ job, row }) => {
        const outputs = outputsOf(job);
        const template = templateOfProfile(job.render_profile);
        return <button key={job.id} type="button" onClick={() => setOpen({ job, title: row.title })} className={`${card} group flex flex-col overflow-hidden text-left transition hover:border-primary/40 hover:shadow-sm`}>
          <span className="relative grid aspect-video place-items-center overflow-hidden bg-gradient-to-br from-neutral-800 to-neutral-950 text-white">{template ? <span aria-hidden="true" className="absolute inset-0 bg-contain bg-center bg-no-repeat opacity-90" style={{ backgroundImage: `url(/templates/${template}.jpg)` }} /> : <Clapperboard aria-hidden="true" className="size-8 opacity-30" />}<span className="absolute grid size-11 place-items-center rounded-full bg-white/15 backdrop-blur transition group-hover:bg-white/25"><Play className="size-5 translate-x-0.5" fill="currentColor" /></span></span>
          <span className="grid gap-0.5 p-3"><span className="truncate font-medium">{row.title}</span><span className="text-xs text-muted-foreground">{outputs.map(output => output.ratio).join(" · ")} · {ago(job.created_at)}</span></span>
        </button>;
      })}</div>}
    <Dialog open={!!open} onOpenChange={next => { if (!next) setOpen(null); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{open?.title}</DialogTitle><DialogDescription>Video đã dựng xong. Bấm phát để xem.</DialogDescription></DialogHeader>
        {open && <JobViewer job={open.job} />}
      </DialogContent>
    </Dialog>
  </>;
}
