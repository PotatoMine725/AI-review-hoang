import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "cn";
import { hostOf, STEP_LABELS } from "@/features/pipeline/model";
import type { ProjectRow } from "./data";
import { ago, card, StatusPill } from "./ui";

export function ProjectCard({ row }: { row: ProjectRow }) {
  const done = row.status.tone === "done";
  return <Link href={`/app/projects/${row.product.id}`} className={cn(card, "group flex flex-col gap-4 p-4 transition hover:border-primary/40 hover:shadow-sm")}>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><p className="truncate font-medium">{row.title}</p><p className="truncate text-xs text-muted-foreground">{hostOf(row.product.website_url)}</p></div>
      <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition group-hover:text-primary" />
    </div>
    <div className="flex gap-1" role="img" aria-label={`Bước ${row.status.step + 1}/4: ${STEP_LABELS[row.status.step]}`}>
      {STEP_LABELS.map((label, index) => <span key={label} className={cn("h-1.5 flex-1 rounded-full", index < row.status.step || done ? "bg-primary" : index === row.status.step ? "bg-primary/45" : "bg-muted")} />)}
    </div>
    <div className="flex items-center justify-between gap-2"><StatusPill tone={row.status.tone}>{row.status.label}</StatusPill><span className="text-xs text-muted-foreground">{ago(row.updatedAt)}</span></div>
  </Link>;
}
