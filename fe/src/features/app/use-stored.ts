"use client";
import { useCallback, useMemo, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => { listeners.delete(callback); window.removeEventListener("storage", callback); };
}
const read = (key: string) => { try { return localStorage.getItem(key) ?? ""; } catch { return ""; } };

/** Giá trị nhỏ lưu ở localStorage, dùng chung giữa các trang (đổi ở Cài đặt thì trang dự án thấy ngay). `fallback` phải là hằng cố định. */
export function useStored<T extends object>(key: string, fallback: T): [T, (next: T) => void] {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => "");
  const value = useMemo<T>(() => { try { return raw ? { ...fallback, ...JSON.parse(raw) } : fallback; } catch { return fallback; } }, [raw, fallback]);
  const set = useCallback((next: T) => {
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* vẫn dùng được trong phiên này */ }
    listeners.forEach(listener => listener());
  }, [key]);
  return [value, set];
}

// Cùng khoá với trang Pipeline cũ để giữ lựa chọn của người dùng.
export const TECH_KEY = "reviewlab.pipeline.tech.v1";
export const CHOICE_KEY = "reviewlab.pipeline.choice.v1";
export const TECH_DEFAULT = { assetsPath: "", assets: "" };
export type Tech = typeof TECH_DEFAULT;
export const CHOICE_DEFAULT: { template?: string; voice?: string; mode?: "preview" | "final"; ratios?: string[] } = {};
