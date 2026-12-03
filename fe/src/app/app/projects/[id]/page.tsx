import type { Metadata } from "next";
import { ProjectPage } from "@/features/app/project";

export const metadata: Metadata = { title: "Dự án — Reviewlab" };
export default async function Page({ params }: PageProps<"/app/projects/[id]">) {
  const { id } = await params;
  return <ProjectPage id={id} />;
}
