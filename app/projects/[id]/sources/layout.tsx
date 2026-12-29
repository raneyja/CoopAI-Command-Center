import { notFound } from "next/navigation";
import { openProject } from "@/lib/project-page";

export default async function SourcesLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const opened = await openProject((await params).id);
  if (!opened || opened.role === "standard") notFound();
  return children;
}
