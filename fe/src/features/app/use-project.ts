"use client";
import { useCallback, useEffect, useState } from "react";
import { worker } from "@/lib/api/worker-client";
import type { Job } from "@/lib/api/worker";
import { getProduct, listJobs, listPkbVersions, listScripts, type PkbRow, type ProductRow, type ScriptRow } from "@/lib/api/pipeline-data";
import { isActiveJob, projectStatus, projectTitle, summarizePkb, type StepIndex } from "@/features/pipeline/model";
import { messageOf } from "./data";

export type Notice = { step: StepIndex; message: string };

/** Mọi thứ của một dự án. Trạng thái các bước suy ra từ dữ liệu nên tải lại trang vẫn đúng. */
export function useProject(id: string) {
  const [product, setProduct] = useState<ProductRow | null | undefined>(undefined);
  const [data, setData] = useState<{ pkbs: PkbRow[]; scripts: ScriptRow[]; jobs: Job[] }>({ pkbs: [], scripts: [], jobs: [] });
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const load = useCallback(async () => {
    try {
      const [row, pkbs, scripts, jobs] = await Promise.all([getProduct(id), listPkbVersions(id), listScripts(id), listJobs(id)]);
      setProduct(row); setData({ pkbs, scripts, jobs }); setLoadError("");
    } catch (cause) { setLoadError(messageOf(cause)); setProduct(current => current ?? null); }
  }, [id]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  // Job đang chạy: poll tới khi xong rồi nạp lại (PKB mới sau crawl, MP4 sau dựng video).
  const activeJob = data.jobs.find(isActiveJob)?.id;
  useEffect(() => {
    if (!activeJob) return;
    const controller = new AbortController();
    worker.waitForJob(activeJob, { signal: controller.signal, onUpdate: job => setData(current => ({ ...current, jobs: current.jobs.map(item => item.id === job.id ? job : item) })) })
      .then(() => load())
      .catch(cause => { if (!controller.signal.aborted) setLoadError(messageOf(cause)); });
    return () => controller.abort();
  }, [activeJob, load]);

  // Sinh/sửa kịch bản là một request dài (tới vài phút) và không có job để theo dõi, nên cảnh báo khi đóng tab.
  useEffect(() => {
    if (busy !== "script" && busy !== "script-revise") return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  /** Chạy một thao tác; lỗi hiện ngay tại bước đó và không bị xoá khi nạp lại dữ liệu. */
  const act = useCallback(async (step: StepIndex, label: string, action: () => Promise<unknown>, explain?: (cause: unknown) => string | undefined) => {
    if (busy) return false;
    setBusy(label); setNotice(null);
    try { await action(); await load(); return true; }
    catch (cause) { setNotice({ step, message: explain?.(cause) ?? messageOf(cause) }); await load(); return false; }
    finally { setBusy(null); }
  }, [busy, load]);

  const pkb = data.pkbs[0];
  const script = data.scripts[0];
  const crawl = data.jobs.find(job => job.job_type === "crawl");
  const videos = data.jobs.filter(job => job.job_type === "video");
  const status = projectStatus({ crawl, pkbStatus: pkb?.status, scriptStatus: script?.status, videos });
  const title = product ? projectTitle(product, pkb ? summarizePkb(pkb.data).name : "") : "";
  return { product, pkb, script, scripts: data.scripts, crawl, videos, status, title, busy, notice, loadError, act, reload: load };
}
export type ProjectState = ReturnType<typeof useProject>;
