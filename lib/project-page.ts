import { cache } from "react";
import { notFound } from "next/navigation";
import { currentRows, listProjectShells, listProjects, noteAccessDenied, projectFor, projectShell, roleForProject } from "@/lib/store";
import type { SeatRole } from "@/lib/roles";
import type { Project } from "@/lib/types";
import { currentViewer, type Viewer } from "@/lib/viewer";

export async function requireProject(id: string): Promise<Project | null> {
  const opened = await openProject(id);
  if (!opened) return null;
  return opened.project;
}

export async function openManagedProject(id: string) {
  const opened = await openProject(id);
  if (!opened) return null;
  if (opened.role === "standard") {
    await noteAccessDenied(opened.viewer.stage, opened.viewer);
    notFound();
  }
  return opened;
}

export async function openManagedProjectRows(id: string, datasetId?: string) {
  const opened = await openManagedProject(id);
  if (!opened) return null;
  const full = await projectFor(opened.viewer.stage, id, opened.viewer, (dataset, version) => version.current && (datasetId === undefined || dataset.id === datasetId));
  if (!full) notFound();
  return { ...opened, project: full };
}

export const openProject = cache(async (id: string): Promise<{ project: Project; role: SeatRole; viewer: Viewer } | null> => {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const project = await projectShell(viewer.stage, id, viewer);
  if (!project) {
    await noteAccessDenied(viewer.stage, viewer);
    notFound();
  }
  const role = await roleForProject(viewer.stage, viewer, id);
  if (!role) {
    await noteAccessDenied(viewer.stage, viewer);
    notFound();
  }
  return { project, role, viewer };
});

export const openProjectRows = cache(async (id: string, datasetId?: string): Promise<{ project: Project; role: SeatRole; viewer: Viewer } | null> => {
  const opened = await openProject(id);
  if (!opened) return null;
  const full = await projectFor(opened.viewer.stage, id, opened.viewer, (dataset, version) => version.current && (datasetId === undefined || dataset.id === datasetId));
  if (!full) notFound();
  return { ...opened, project: full };
});

export const visibleProjects = cache(async () => {
  const viewer = await currentViewer();
  if (!viewer) return { viewer: null, projects: [] as Project[] };
  return { viewer, projects: await listProjectShells(viewer.stage, viewer) };
});

export const visibleProjectsWithRows = cache(async () => {
  const viewer = await currentViewer();
  if (!viewer) return { viewer: null, projects: [] as Project[] };
  return { viewer, projects: await listProjects(viewer.stage, viewer, currentRows) };
});
