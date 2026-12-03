"use client";
import { useState } from "react";
import Link from "next/link";
import { FolderOpen, Plus, Search } from "lucide-react";
import { hostOf } from "@/features/pipeline/model";
import { useProjects } from "./data";
import { ProjectCard } from "./project-card";
import { EmptyState, ErrorNote, PageHeader, Spinner } from "./ui";

export function Projects() {
  const { rows, error } = useProjects();
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = rows?.filter(row => !needle || `${row.title} ${hostOf(row.product.website_url)}`.toLowerCase().includes(needle)) ?? [];
  return <>
    <PageHeader title="Dự án" subtitle="Mỗi sản phẩm là một dự án, từ link đến video." actions={<Link href="/app" className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"><Plus className="size-4" />Dự án mới</Link>} />
    {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}
    {rows === null ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />Đang tải…</p>
      : rows.length === 0 ? <EmptyState icon={<FolderOpen className="size-5" />} title="Chưa có dự án nào">Dán link sản phẩm ở trang chủ để tạo video đầu tiên.<div className="mt-4"><Link href="/app" className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Tạo video</Link></div></EmptyState>
      : <>
        <label className="relative mb-5 block max-w-sm"><span className="sr-only">Tìm dự án</span><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input type="search" placeholder="Tìm dự án…" value={query} onChange={event => setQuery(event.target.value)} className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50" /></label>
        {shown.length === 0 ? <p className="text-sm text-muted-foreground">Không có dự án khớp “{query}”.</p> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{shown.map(row => <ProjectCard key={row.product.id} row={row} />)}</div>}
      </>}
  </>;
}
