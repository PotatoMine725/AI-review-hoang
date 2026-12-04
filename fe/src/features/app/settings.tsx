"use client";
import { useAuth } from "@/features/auth/provider";
import { usePreferences } from "@/features/preferences/provider";
import { cn } from "cn";
import { Monitor, Moon, Sun } from "lucide-react";
import { TECH_DEFAULT, TECH_KEY, useStored } from "./use-stored";
import { card, PageHeader } from "./ui";

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <section className={`${card} p-5`}><h2 className="font-semibold">{title}</h2>{hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}<div className="mt-4 grid gap-4">{children}</div></section>;
}
const field = "w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function SettingsPage() {
  const { account, signOut } = useAuth();
  const { theme, setTheme } = usePreferences();
  const [tech, setTech] = useStored(TECH_KEY, TECH_DEFAULT);
  return <>
    <PageHeader title="Cài đặt" />
    <div className="grid max-w-2xl gap-5">
      <Section title="Tài khoản">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0"><p className="font-medium">{account?.name}</p><p className="truncate text-sm text-muted-foreground">{account?.email}</p></div>
          <button type="button" className="h-9 rounded-lg border border-border px-3.5 text-sm font-medium hover:bg-muted" onClick={() => { void signOut(); }}>Đăng xuất</button>
        </div>
      </Section>

      <Section title="Giao diện">
        <div role="radiogroup" aria-label="Giao diện" className="inline-flex w-fit rounded-lg bg-muted p-0.5">
          {([["light", "Sáng", Sun], ["dark", "Tối", Moon]] as const).map(([id, label, Icon]) => <button key={id} type="button" role="radio" aria-checked={theme === id} onClick={() => setTheme(id)} className={cn("flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition", theme === id ? "bg-background shadow-xs" : "text-muted-foreground hover:text-foreground")}><Icon className="size-4" />{label}</button>)}
        </div>
      </Section>

      <Section title="Nâng cao" hint="Chỉ cần khi worker báo thiếu tài nguyên. Để trống thì worker dùng cấu hình mặc định của máy dựng.">
        <label className="grid gap-1.5 text-sm font-medium"><span className="flex items-center gap-2"><Monitor className="size-4 text-muted-foreground" />assets_path</span>
          <input type="text" value={tech.assetsPath} onChange={event => setTech({ ...tech, assetsPath: event.target.value })} placeholder="D:/Code/.../assets.json" className={cn(field, "h-9")} />
          <span className="text-xs font-normal text-muted-foreground">Áp dụng cho MỌI sản phẩm chưa có tư liệu tự quay. Sản phẩm đã được worker tự quay (khi phân tích) luôn dùng tư liệu của chính nó. Trống = WORKER_ASSETS_PATH của worker.</span></label>
        <label className="grid gap-1.5 text-sm font-medium">permitted_assets (JSON)
          <textarea value={tech.assets} onChange={event => setTech({ ...tech, assets: event.target.value })} rows={5} placeholder='[{"asset_id":"...","kind":"screen_recording","source_id":null,"allowed_use":["internal_demo"],"rights_basis":"..."}]' className={cn(field, "py-2 font-mono text-xs")} />
          <span className="text-xs font-normal text-muted-foreground">Áp dụng cho MỌI sản phẩm và thay tư liệu worker tự quay: nên để trống. Trống = tư liệu tự quay của sản phẩm, rồi tới WORKER_PERMITTED_ASSETS. product_id được điền tự động.</span></label>
      </Section>
    </div>
  </>;
}
