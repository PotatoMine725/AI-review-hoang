"use client";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FolderOpen, Film, LogOut, Menu, Plus, Settings, Sparkles, X } from "lucide-react";
import { cn } from "cn";
import { useAuth } from "@/features/auth/provider";
import { Spinner } from "./ui";

const NAV = [
  { href: "/app/projects", label: "Dự án", icon: FolderOpen },
  { href: "/app/videos", label: "Video", icon: Film },
  { href: "/app/settings", label: "Cài đặt", icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { account, ready, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (ready && !account) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [ready, account, pathname, router]);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  if (!ready || !account) return <div className="grid min-h-dvh place-items-center bg-background text-sm text-muted-foreground"><p role="status" className="flex items-center gap-2"><Spinner />Đang mở không gian làm việc…</p></div>;

  const initials = account.name.split(/\s+/).map(part => part[0]).slice(-2).join("").toUpperCase() || "?";
  const sidebar = <div className="flex h-full flex-col gap-6 p-4">
    <div className="flex items-center justify-between">
      <Link href="/app" onClick={() => setOpen(false)} className="px-2 text-xl font-semibold tracking-tight">reviewlab<span className="text-primary">.</span></Link>
      <button type="button" aria-label="Đóng menu" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted lg:hidden" onClick={() => setOpen(false)}><X className="size-5" /></button>
    </div>
    <Link href="/app" onClick={() => setOpen(false)} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90"><Plus className="size-4" />Tạo video mới</Link>
    <nav aria-label="Điều hướng chính" className="flex flex-col gap-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`) || (href === "/app/projects" && pathname.startsWith("/app/projects"));
        return <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={cn("flex h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium transition", active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}><Icon className="size-4" />{label}</Link>;
      })}
    </nav>
    <div className="mt-auto flex items-center gap-3 rounded-lg border border-border p-2.5">
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials}</span>
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{account.name}</p><p className="truncate text-xs text-muted-foreground">{account.email}</p></div>
      <button type="button" aria-label="Đăng xuất" title="Đăng xuất" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => { void signOut(); }}><LogOut className="size-4" /></button>
    </div>
  </div>;

  return <div className="min-h-dvh bg-background text-foreground">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring">Đến nội dung chính</a>
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-border bg-sidebar lg:block">{sidebar}</aside>
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur lg:hidden">
      <button type="button" aria-label="Mở menu" aria-expanded={open} className="rounded-md p-1.5 hover:bg-muted" onClick={() => setOpen(true)}><Menu className="size-5" /></button>
      <Link href="/app" className="text-lg font-semibold tracking-tight">reviewlab<span className="text-primary">.</span></Link>
      <Sparkles aria-hidden="true" className="ml-auto size-4 text-muted-foreground" />
    </header>
    {open && <div className="fixed inset-0 z-40 lg:hidden">
      <button type="button" aria-label="Đóng menu" className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
      <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-border bg-sidebar shadow-xl">{sidebar}</aside>
    </div>}
    <main id="main-content" tabIndex={-1} className="lg:pl-60"><div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8 sm:py-10">{children}</div></main>
  </div>;
}
