"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { accountFromUser, normalizeEmail, resolveAuthBypass, validateRegistration, type Account } from "./model";

type Auth = {
  account: Account | null; ready: boolean; error: boolean;
  signIn: (email: string, password: string) => Promise<Account>;
  signUp: (name: string, email: string, password: string, confirmation: string) => Promise<Account>;
  signOut: () => Promise<void>;
};
const Context = createContext<Auth | null>(null);

// Bypass đăng nhập cho dev local (xem resolveAuthBypass). NEXT_PUBLIC_* phải viết nguyên văn để Next thay lúc build.
const bypass = resolveAuthBypass({
  flag: process.env.NEXT_PUBLIC_AUTH_BYPASS, nodeEnv: process.env.NODE_ENV, supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  email: process.env.NEXT_PUBLIC_AUTH_BYPASS_EMAIL, password: process.env.NEXT_PUBLIC_AUTH_BYPASS_PASSWORD, role: process.env.NEXT_PUBLIC_AUTH_BYPASS_ROLE,
});
const BYPASS_OFF_KEY = "reviewlab.auth.bypass-off";
type SessionUser = Parameters<typeof accountFromUser>[0];
function toAccount(user: SessionUser): Account {
  const account = accountFromUser(user);
  return bypass && account.email === bypass.email ? { ...account, name: bypass.name, role: bypass.role } : account;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) { Promise.resolve().then(() => { setError(true); setReady(true); }); return; }
    let alive = true;
    supabase.auth.getSession()
      .then(async ({ data }) => {
        let session = data.session;
        if (!session && bypass && !sessionStorage.getItem(BYPASS_OFF_KEY)) session = await bypassSession(supabase);
        if (alive) setAccount(session ? toAccount(session.user) : null);
      })
      .catch(() => { if (alive) setError(true); })
      .finally(() => { if (alive) setReady(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (alive) setAccount(session ? toAccount(session.user) : null);
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);

  function client() {
    const supabase = getSupabase();
    if (!supabase || error) throw new Error("config");
    return supabase;
  }
  async function signIn(email: string, password: string) {
    const { data, error: failure } = await client().auth.signInWithPassword({ email: normalizeEmail(email), password });
    if (failure || !data.user) throw new Error(failure?.code === "invalid_credentials" || failure?.status === 400 ? "credentials" : "network");
    const next = toAccount(data.user);
    setAccount(next);
    return next;
  }
  async function signUp(name: string, email: string, password: string, confirmation: string) {
    validateRegistration(name, email, password, confirmation);
    const { data, error: failure } = await client().auth.signUp({ email: normalizeEmail(email), password, options: { data: { name: name.trim() } } });
    if (failure) throw new Error(failure.code === "user_already_exists" ? "duplicate" : "network");
    // Supabase giả lập "email đã tồn tại" bằng user không có identity khi bật xác nhận email.
    if (data.user && data.user.identities?.length === 0) throw new Error("duplicate");
    if (!data.session || !data.user) throw new Error("confirm");
    const next = toAccount(data.user);
    setAccount(next);
    return next;
  }
  async function signOut() {
    if (bypass) sessionStorage.setItem(BYPASS_OFF_KEY, "1");  // đã chủ động đăng xuất: không tự đăng nhập lại trong tab này
    await getSupabase()?.auth.signOut();
    setAccount(null);
  }
  return <Context.Provider value={{ account, ready, error, signIn, signUp, signOut }}>
    {children}
    {bypass && account && <div role="status" style={{ position: "fixed", left: 8, bottom: 8, zIndex: 9999, padding: "2px 8px", borderRadius: 6, background: "#b45309", color: "#fff", fontSize: 11, fontWeight: 700, pointerEvents: "none" }}>DEV · bypass đăng nhập</div>}
  </Context.Provider>;
}

export function useAuth() {
  const auth = useContext(Context);
  if (!auth) throw new Error("AuthProvider required");
  return auth;
}

/** Đăng nhập tài khoản dev cố định; chưa có thì đăng ký (Supabase local không bật xác nhận email). */
async function bypassSession(supabase: NonNullable<ReturnType<typeof getSupabase>>) {
  if (!bypass) return null;
  const credentials = { email: bypass.email, password: bypass.password };
  const first = await supabase.auth.signInWithPassword(credentials);
  if (!first.error) return first.data.session;
  const created = await supabase.auth.signUp({ ...credentials, options: { data: { name: bypass.name } } });
  if (!created.error && created.data.session) return created.data.session;
  const retry = await supabase.auth.signInWithPassword(credentials);
  return retry.error ? null : retry.data.session;
}
