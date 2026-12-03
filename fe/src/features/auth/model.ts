export type Account = { id: string; name: string; email: string; role: "creator" | "admin" };

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function validateRegistration(name: string, email: string, password: string, confirmation: string) {
  if (name.trim().length < 2 || name.trim().length > 80) throw new Error("name");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email))) throw new Error("email");
  if (password.length < 8 || password.length > 128) throw new Error("password");
  if (password !== confirmation) throw new Error("confirmation");
}

type AuthUser = { id: string; email?: string; user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown> };

// Role chỉ lấy từ app_metadata (chỉ service_role ghi được); user_metadata do chính người dùng sửa nên không tin.
// BE hiện chỉ có owner, nên mọi tài khoản thật là creator; admin chỉ để mở các trang admin còn dùng dữ liệu mẫu.
export function accountFromUser(user: AuthUser): Account {
  const email = user.email ?? "";
  const name = typeof user.user_metadata?.name === "string" && user.user_metadata.name.trim() ? user.user_metadata.name.trim() : email.split("@")[0];
  return { id: user.id, name, email, role: user.app_metadata?.role === "admin" ? "admin" : "creator" };
}

export function loginDestination(next: string | null, role: Account["role"]) {
  if (next?.startsWith("/creator/") || (role === "admin" && next?.startsWith("/admin/"))) return next;
  return role === "admin" ? "/admin/users" : "/creator/create";
}

export type AuthBypass = { email: string; password: string; name: string; role: Account["role"] };

type BypassEnv = { flag?: string; nodeEnv?: string; supabaseUrl?: string; email?: string; password?: string; role?: string };

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Bypass đăng nhập CHỈ để dev local: tự đăng nhập một tài khoản dev cố định bằng Supabase Auth thật,
 * nên token vẫn do Supabase ký và worker (BE) kiểm như mọi người dùng, không có đường tắt nào ở BE.
 * Trả null (tức là tắt) trừ khi đủ cả ba: cờ NEXT_PUBLIC_AUTH_BYPASS=1, không phải production,
 * và Supabase trỏ về máy local (không bao giờ tự đăng nhập vào một dự án Supabase từ xa).
 * `role` chỉ đổi cách FE hiển thị (mở các trang admin dùng dữ liệu mẫu), không đổi quyền ở BE.
 */
export function resolveAuthBypass(env: BypassEnv): AuthBypass | null {
  if (env.flag !== "1" || env.nodeEnv === "production") return null;
  let host = "";
  try { host = new URL(env.supabaseUrl ?? "").hostname; } catch { return null; }
  if (!LOCAL_HOSTS.has(host)) return null;
  return {
    email: normalizeEmail(env.email || "dev@reviewlab.local"),
    password: env.password || "dev-password-123",
    name: "Dev",
    role: env.role === "admin" ? "admin" : "creator",
  };
}
