import { notFound } from "next/navigation";
import { getProject } from "@/lib/store";
import type { Project } from "@/lib/types";
import { currentViewer } from "@/lib/viewer";

export async function requireProject(id: string): Promise<Project | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const project = getProject(viewer.stage, id);
  if (!project) notFound();
  return project;
}
