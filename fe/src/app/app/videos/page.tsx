import type { Metadata } from "next";
import { Videos } from "@/features/app/videos";

export const metadata: Metadata = { title: "Video — Reviewlab" };
export default function Page() { return <Videos />; }
