import type { Metadata } from "next";
import { Projects } from "@/features/app/projects";

export const metadata: Metadata = { title: "Dự án — Reviewlab" };
export default function Page() { return <Projects />; }
