"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Link2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/provider";
import { createProject, messageOf, useProjects } from "./data";
import { ProjectCard } from "./project-card";
import { ErrorNote, Spinner } from "./ui";

const HOW = ["Dán link sản phẩm", "Xác nhận thông tin", "Duyệt kịch bản", "Chọn phong cách và giọng đọc", "Nhận video"];

export function Home() {
  const { account } = useAuth();
  const router = useRouter();
  const { rows } = useProjects();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try { router.push(`/app/projects/${await createProject(url, account?.name ?? "Merchant")}`); }
    catch (cause) { setError(messageOf(cause)); setBusy(false); }
  }

  const recent = rows?.slice(0, 6) ?? [];
  return <div className="flex flex-col gap-12">
    <section className="flex flex-col items-center gap-6 pt-4 text-center sm:pt-10" aria-labelledby="home-title">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary"><Wand2 className="size-3.5" />Video giới thiệu sản phẩm bằng AI</span>
      <h1 id="home-title" className="max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">Biến link sản phẩm thành video</h1>
      <p className="max-w-xl text-muted-foreground">Dán địa chỉ trang sản phẩm. Reviewlab đọc thông tin, viết kịch bản, lồng tiếng và dựng video cho bạn.</p>
      <form onSubmit={submit} className="flex w-full max-w-2xl flex-col gap-2 sm:flex-row" aria-label="Tạo video từ link">
        <label className="relative flex-1">
          <span className="sr-only">Link sản phẩm</span>
          <Link2 aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input type="text" inputMode="url" required autoFocus placeholder="https://trang-san-pham.com" value={url} onChange={event => setUrl(event.target.value)} disabled={busy} className="h-12 w-full rounded-xl border border-input bg-background pl-10 pr-4 text-base shadow-xs outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60" />
        </label>
        <Button type="submit" disabled={busy || !url.trim()} className="h-12 rounded-xl px-6 text-base">{busy ? <><Spinner />Đang tạo…</> : <>Tạo video<ArrowRight /></>}</Button>
      </form>
      {error && <div className="w-full max-w-2xl text-left"><ErrorNote>{error}</ErrorNote></div>}
      <ol className="mt-2 flex flex-wrap justify-center gap-x-2 gap-y-1 text-xs text-muted-foreground" aria-label="Các bước">
        {HOW.map((step, index) => <li key={step} className="flex items-center gap-2"><span className="grid size-5 place-items-center rounded-full bg-muted text-[11px] font-medium text-foreground">{index + 1}</span>{step}{index < HOW.length - 1 && <span aria-hidden="true" className="text-border">—</span>}</li>)}
      </ol>
    </section>

    {recent.length > 0 && <section aria-labelledby="recent-title">
      <div className="mb-4 flex items-center justify-between"><h2 id="recent-title" className="text-lg font-semibold">Dự án gần đây</h2><Link href="/app/projects" className="text-sm text-muted-foreground hover:text-foreground">Xem tất cả</Link></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{recent.map(row => <ProjectCard key={row.product.id} row={row} />)}</div>
    </section>}
  </div>;
}
