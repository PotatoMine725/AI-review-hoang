"use client";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/** Khung cho trang public và đăng nhập; khu làm việc `/app` có layout riêng (features/app/shell.tsx). */
export function SiteShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/app" || pathname.startsWith("/app/")) return <>{children}</>;
  const auth = pathname === "/login" || pathname === "/signup";
  return <div className={`studio-app ${auth ? "auth-route" : "public-app"}`}>{children}</div>;
}
