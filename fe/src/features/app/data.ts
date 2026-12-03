"use client";
import { useCallback, useEffect, useState } from "react";
import { worker } from "@/lib/api/worker-client";
import { WorkerApiError, type Job } from "@/lib/api/worker";
import { ensureMerchant, listProducts, loadOverview, type ProductRow } from "@/lib/api/pipeline-data";
import { isActiveJob, newKey, projectStatus, projectTitle, summarizePkb, type ProjectStatus } from "@/features/pipeline/model";

export function messageOf(error: unknown) {
  if (error instanceof WorkerApiError) return error.detail;
  return error instanceof Error ? error.message : "Có lỗi xảy ra.";
}

/** Chấp nhận "example.com" không có scheme. */
export function normalizeUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const candidate = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try { const url = new URL(candidate); return url.hostname.includes(".") ? url.toString() : null; } catch { return null; }
}

const sameSite = (a: string, b: string) => {
  const key = (value: string) => { try { const url = new URL(value); return `${url.host.toLowerCase().replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}${url.search}`; } catch { return value; } };
  return key(a) === key(b);
};

/** Tạo sản phẩm rồi chạy crawl ngay; trả về id để mở trang dự án. Link đã có dự án thì mở lại dự án đó. */
export async function createProject(rawUrl: string, displayName: string): Promise<string> {
  const url = normalizeUrl(rawUrl);
  if (!url) throw new Error("Link chưa hợp lệ. Hãy dán địa chỉ trang sản phẩm, ví dụ https://trang-san-pham.com.");
  const existing = (await listProducts()).find(item => sameSite(item.website_url, url));
  if (existing) return existing.id;
  await ensureMerchant(displayName);
  let product;
  try { product = await worker.createProduct({ website_url: url }); }
  catch (cause) {
    // 409: BE coi link này đã có sản phẩm (có thể khác path/query). Mở lại dự án cùng tên miền thay vì báo lỗi.
    const host = (value: string) => { try { return new URL(value).host.toLowerCase().replace(/^www\./, ""); } catch { return value; } };
    const same = cause instanceof WorkerApiError && cause.status === 409 ? (await listProducts()).find(item => host(item.website_url) === host(url)) : undefined;
    if (same) return same.id;
    throw cause;
  }
  await worker.createCrawlJob(product.id, newKey("crawl"));
  return product.id;
}

export type ProjectRow = { product: ProductRow; title: string; status: ProjectStatus; jobs: Job[]; videos: Job[]; updatedAt: string };

/** Danh sách mọi dự án kèm trạng thái suy ra từ dữ liệu; tự nạp lại mỗi 5 giây khi còn job đang chạy. */
export function useProjects() {
  const [rows, setRows] = useState<ProjectRow[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const { products, jobs, pkbs, scripts } = await loadOverview();
      const next = products.map<ProjectRow>(product => {
        const own = jobs.filter(job => job.product_id === product.id);
        const videos = own.filter(job => job.job_type === "video");
        const pkb = pkbs.find(item => item.product_id === product.id);
        const script = scripts.find(item => item.product_id === product.id);
        const status = projectStatus({ crawl: own.find(job => job.job_type === "crawl"), pkbStatus: pkb?.status, scriptStatus: script?.status, videos });
        const updatedAt = [product.created_at, ...own.map(job => job.finished_at ?? job.created_at)].sort().at(-1)!;
        return { product, title: projectTitle(product, pkb ? summarizePkb(pkb.data).name : ""), status, jobs: own, videos, updatedAt };
      });
      setRows(next); setError("");
    } catch (cause) { setError(messageOf(cause)); setRows(current => current ?? []); }
  }, []);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  const busy = rows?.some(row => row.jobs.some(isActiveJob)) ?? false;
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => { void load(); }, 5000);
    return () => clearInterval(timer);
  }, [busy, load]);
  return { rows, error, reload: load };
}
