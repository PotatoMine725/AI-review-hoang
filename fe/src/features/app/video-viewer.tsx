"use client";
import { useEffect, useState } from "react";
import { Download, Play } from "lucide-react";
import { cn } from "cn";
import { worker } from "@/lib/api/worker-client";
import type { Job } from "@/lib/api/worker";
import { messageOf } from "./data";
import { ErrorNote, Spinner } from "./ui";

export const outputsOf = (job: Job) => (job.result_manifest?.outputs ?? []).filter(output => output.ok);

/** MP4 cần header Authorization nên tải bằng fetch rồi phát từ blob URL. Chỉ tải khi người dùng bấm xem (hoặc `autoLoad`). */
function Player({ jobId, ratio, autoLoad }: { jobId: string; ratio: string; autoLoad: boolean }) {
  const [wanted, setWanted] = useState(autoLoad);
  const [state, setState] = useState<{ url?: string; error?: string }>({});
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    let created: string | undefined;
    worker.videoBlobUrl(jobId, ratio, controller.signal)
      .then(url => { created = url; if (controller.signal.aborted) URL.revokeObjectURL(url); else setState({ url }); })
      .catch(cause => { if (!controller.signal.aborted) setState({ error: messageOf(cause) }); });
    return () => { controller.abort(); if (created) URL.revokeObjectURL(created); };
  }, [wanted, jobId, ratio]);

  const portrait = ratio === "9:16";
  const frame = cn("relative mx-auto overflow-hidden rounded-xl bg-black", portrait ? "aspect-[9/16] max-h-[70vh]" : "aspect-video w-full");
  if (state.error) return <div className="grid gap-2"><ErrorNote>{state.error}</ErrorNote><button type="button" className="text-sm text-primary underline-offset-4 hover:underline" onClick={() => { setState({}); setWanted(false); setTimeout(() => setWanted(true)); }}>Thử lại</button></div>;
  if (!state.url) return <button type="button" onClick={() => setWanted(true)} disabled={wanted} aria-label={`Xem video ${ratio}`} className={cn(frame, "grid place-items-center text-white transition hover:bg-neutral-900")}>
    <span className="grid size-14 place-items-center rounded-full bg-white/15 backdrop-blur">{wanted ? <Spinner className="size-6" /> : <Play className="size-6 translate-x-0.5" fill="currentColor" />}</span>
  </button>;
  return <div className="grid gap-3">
    <video src={`${state.url}#t=1`} controls autoPlay={!autoLoad} playsInline aria-label={`Video ${ratio}`} className={cn(frame, "object-contain")} />
    <a href={state.url} download={`video-${ratio.replace(":", "x")}.mp4`} className="mx-auto inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3.5 text-sm font-medium hover:bg-muted"><Download className="size-4" />Tải xuống MP4</a>
  </div>;
}

export function JobViewer({ job, autoLoad = false }: { job: Job; autoLoad?: boolean }) {
  const outputs = outputsOf(job);
  const [ratio, setRatio] = useState(outputs[0]?.ratio ?? "");
  const current = outputs.find(output => output.ratio === ratio) ?? outputs[0];
  if (!current) return <p className="text-sm text-muted-foreground">Job này không có video hợp lệ.</p>;
  return <div className="grid gap-3">
    {outputs.length > 1 && <div role="tablist" aria-label="Tỉ lệ khung hình" className="mx-auto inline-flex rounded-lg bg-muted p-0.5">
      {outputs.map(output => <button key={output.ratio} type="button" role="tab" aria-selected={output.ratio === current.ratio} onClick={() => setRatio(output.ratio)} className={cn("rounded-md px-3 py-1 text-sm font-medium transition", output.ratio === current.ratio ? "bg-background shadow-xs" : "text-muted-foreground hover:text-foreground")}>{output.ratio}{output.duration_s ? ` · ${Math.round(output.duration_s)}s` : ""}</button>)}
    </div>}
    <Player key={`${job.id}-${current.ratio}`} jobId={job.id} ratio={current.ratio} autoLoad={autoLoad} />
  </div>;
}
