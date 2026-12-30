import { notFound } from "next/navigation";
import { openProject } from "@/lib/project-page";
import { noteAccessDenied } from "@/lib/store";

export default async function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const opened = await openProject((await params).id);
  if (!opened || opened.role === "standard") {
    if (opened) await noteAccessDenied(opened.viewer.stage, opened.viewer);
    notFound();
  }
  return children;
}
