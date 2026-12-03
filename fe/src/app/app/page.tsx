import type { Metadata } from "next";
import { Home } from "@/features/app/home";

export const metadata: Metadata = { title: "Tạo video — Reviewlab" };
export default function Page() { return <Home />; }
