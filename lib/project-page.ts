import { notFound } from "next/navigation";
import { findMember } from "@/lib/members";
import { listProjects, projectFor } from "@/lib/store";
import type { Project, Role } from "@/lib/types";
import { currentViewer, type Viewer } from "@/lib/viewer";

export async function requireProject(id: string): Promise<Project | null> {
  const opened = await openProject(id);
  if (!opened) return null;
  return opened.project;
}

export async function openProject(id: string): Promise<{ project: Project; role: Role; viewer: Viewer } | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const project = (await projectFor(viewer.stage, id, viewer));
  if (!project) notFound();
  const member = findMember(project.members, viewer);
  if (!member) notFound();
  return { project, role: member.role, viewer };
}

export async function visibleProjects() {
  const viewer = await currentViewer();
  if (!viewer) return { viewer: null, projects: [] as Project[] };
  return { viewer, projects: (await listProjects(viewer.stage, viewer)) };
}
