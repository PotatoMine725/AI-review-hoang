import type { Metadata } from "next";
import { SettingsPage } from "@/features/app/settings";

export const metadata: Metadata = { title: "Cài đặt — Reviewlab" };
export default function Page() { return <SettingsPage />; }
