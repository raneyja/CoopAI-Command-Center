"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { failQuery } from "@/lib/notices";
import {
  addPlaceRecord,
  createProjectRecord,
  deleteProjectRecord,
  removePlaceRecord,
  renamePlaceRecord,
  updateProjectRecord,
} from "@/lib/store";
import type { Fail } from "@/lib/types";
import { currentViewer } from "@/lib/viewer";

export async function createProject(formData: FormData) {
  const viewer = await currentViewer();
  if (!viewer) redirect(`/?${failQuery({ ok: false, code: "sign-in" })}`);
  const result = createProjectRecord(viewer.stage, {
    name: String(formData.get("name") ?? ""),
    structureId: String(formData.get("structure") ?? ""),
    copyFromId: String(formData.get("copyFrom") ?? ""),
    owner: viewer.name,
  });
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`/?${failQuery(result)}`);
  redirect(`/projects/${result.id}/settings/locations`);
}

export async function updateProject(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings`;
  const viewer = await requireViewer(back);
  const result = updateProjectRecord(viewer.stage, id, {
    name: String(formData.get("name") ?? ""),
    owner: String(formData.get("owner") ?? ""),
    timeZone: String(formData.get("timeZone") ?? ""),
  });
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

export async function deleteProject(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings`;
  const viewer = await requireViewer(back);
  const result = deleteProjectRecord(viewer.stage, id, String(formData.get("confirm") ?? ""));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect("/");
}

export async function addPlace(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings/locations`;
  const viewer = await requireViewer(back);
  const result = addPlaceRecord(viewer.stage, id, {
    name: String(formData.get("name") ?? ""),
    rank: String(formData.get("rank") ?? ""),
    parentId: String(formData.get("parentId") ?? ""),
  });
  revalidatePath(back);
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

export async function renamePlaceAction(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings/locations`;
  const viewer = await requireViewer(back);
  const result = renamePlaceRecord(
    viewer.stage,
    id,
    String(formData.get("placeId") ?? ""),
    String(formData.get("name") ?? ""),
  );
  revalidatePath(back);
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

export async function removePlaceAction(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings/locations`;
  const viewer = await requireViewer(back);
  const result = removePlaceRecord(viewer.stage, id, String(formData.get("placeId") ?? ""));
  revalidatePath(back);
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

async function requireViewer(back: string) {
  const viewer = await currentViewer();
  if (!viewer) redirect(`${back}?${failQuery({ ok: false, code: "sign-in" } satisfies Fail)}`);
  return viewer;
}
