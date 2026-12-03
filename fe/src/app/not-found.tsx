import Link from "next/link";

export default function NotFound() {
  return <section className="mx-auto grid min-h-dvh max-w-md place-content-center gap-3 px-6 text-center">
    <h1 className="text-2xl font-semibold">Không tìm thấy trang</h1>
    <p className="text-sm text-muted-foreground">Kiểm tra lại đường dẫn hoặc quay về không gian làm việc.</p>
    <Link href="/app" className="mx-auto mt-2 inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Về trang chủ</Link>
  </section>;
}
