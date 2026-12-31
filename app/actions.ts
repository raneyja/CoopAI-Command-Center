"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addedQuery, failQuery } from "@/lib/notices";
import {
  addPlaceRecord,
  createProjectRecord,
  deleteProjectRecord,
  invitePeopleRecord,
  removeMemberRecord,
  projectShell,
  removePlaceRecord,
  renamePlaceRecord,
  renameMemberRecord,
  renameProjectName,
  undoNameMatch,
  setMemberRoleRecord,
  updateProjectRecord,
  addProjectName,
} from "@/lib/store";
import type { Added, Fail, Person } from "@/lib/types";
import { currentViewer, type Viewer } from "@/lib/viewer";

export async function createProject(formData: FormData) {
  const viewer = await currentViewer();
  if (!viewer) redirect(`/?${failQuery({ ok: false, code: "sign-in" })}`);
  const result = (await createProjectRecord(viewer.stage, {
    name: String(formData.get("name") ?? ""),
    structureId: String(formData.get("structure") ?? ""),
    copyFromId: String(formData.get("copyFrom") ?? ""),
    person: asPerson(viewer),
  }));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`/?${failQuery(result)}`);
  redirect(`/projects/${result.id}/settings/locations`);
}

export async function updateProject(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings`;
  const viewer = await requireViewer(back);
  const result = (await updateProjectRecord(viewer.stage, asPerson(viewer), id, {
    name: String(formData.get("name") ?? ""),
    owner: String(formData.get("owner") ?? ""),
    timeZone: String(formData.get("timeZone") ?? ""),
  }));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

export async function deleteProject(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings`;
  const viewer = await requireViewer(back);
  const result = (await deleteProjectRecord(viewer.stage, asPerson(viewer), id, String(formData.get("confirm") ?? "")));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect("/");
}

export async function addPlace(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings/locations`;
  const viewer = await requireViewer(back);
  const result = (await addPlaceRecord(viewer.stage, asPerson(viewer), id, {
    name: String(formData.get("name") ?? ""),
    rank: String(formData.get("rank") ?? ""),
    parentId: String(formData.get("parentId") ?? ""),
  }));
  revalidatePath("/", "layout");
  finish(back, "place", result);
}

export async function renamePlaceAction(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings/locations`;
  const viewer = await requireViewer(back);
  const result = (await renamePlaceRecord(
    viewer.stage,
    asPerson(viewer),
    id,
    String(formData.get("placeId") ?? ""),
    String(formData.get("name") ?? ""),
  ));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

export async function removePlaceAction(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings/locations`;
  const viewer = await requireViewer(back);
  const result = (await removePlaceRecord(viewer.stage, asPerson(viewer), id, String(formData.get("placeId") ?? "")));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

export async function renameTrade(formData: FormData) {
  await renameNamed(formData, "trades", `/projects/${String(formData.get("projectId") ?? "")}/settings/trades`);
}

export async function renameCompany(formData: FormData) {
  await renameNamed(formData, "companies", `/projects/${String(formData.get("projectId") ?? "")}/settings/companies`);
}

async function renameNamed(formData: FormData, list: "trades" | "companies", back: string) {
  const id = String(formData.get("projectId") ?? "");
  const viewer = await requireViewer(back);
  const result = (await renameProjectName(
    viewer.stage,
    asPerson(viewer),
    id,
    list,
    String(formData.get("from") ?? ""),
    String(formData.get("name") ?? ""),
  ));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

export async function renamePerson(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings/members`;
  const viewer = await requireViewer(back);
  const result = (await renameMemberRecord(viewer.stage, asPerson(viewer), id, {
    memberId: String(formData.get("memberId") ?? ""),
    name: String(formData.get("name") ?? ""),
  }));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

export async function addTrade(formData: FormData) {
  await addNamed(formData, "trades", `/projects/${String(formData.get("projectId") ?? "")}/settings/trades`);
}

export async function addCompany(formData: FormData) {
  await addNamed(formData, "companies", `/projects/${String(formData.get("projectId") ?? "")}/settings/companies`);
}

async function addNamed(formData: FormData, list: "trades" | "companies", back: string) {
  const id = String(formData.get("projectId") ?? "");
  const viewer = await requireViewer(back);
  const result = (await addProjectName(viewer.stage, asPerson(viewer), id, list, String(formData.get("name") ?? "")));
  revalidatePath("/", "layout");
  finish(back, list === "trades" ? "trade" : "company", result);
}

function finish(back: string, what: "trade" | "company" | "place" | "person", result: Added | Fail): never {
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(`${back}?${addedQuery(what, result)}`);
}

export async function invitePerson(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings/members`;
  const viewer = await requireViewer(back);
  const result = (await invitePeopleRecord(viewer.stage, asPerson(viewer), id, {
    people: String(formData.get("people") ?? ""),
    role: String(formData.get("role") ?? ""),
  }));
  revalidatePath("/", "layout");
  finish(back, "person", result);
}

export async function changeRole(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/settings/members`;
  const viewer = await requireViewer(back);
  const result = (await setMemberRoleRecord(viewer.stage, asPerson(viewer), id, {
    memberId: String(formData.get("memberId") ?? ""),
    role: String(formData.get("role") ?? ""),
  }));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

export async function removePerson(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const memberId = String(formData.get("memberId") ?? "");
  const back = `/projects/${id}/settings/members`;
  const viewer = await requireViewer(back);
  const result = (await removeMemberRecord(viewer.stage, asPerson(viewer), id, memberId));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  const still = (await projectShell(viewer.stage, id, asPerson(viewer)));
  redirect(still ? back : "/");
}

async function requireViewer(back: string) {
  const viewer = await currentViewer();
  if (!viewer) redirect(`${back}?${failQuery({ ok: false, code: "sign-in" } satisfies Fail)}`);
  return viewer;
}

function asPerson(viewer: Viewer): Person {
  return { sub: viewer.sub, email: viewer.email, name: viewer.name };
}

export async function undoMatch(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const kind = formData.get("kind") === "trade" ? "trade" : "company";
  const back = `/projects/${id}/settings/${kind === "trade" ? "trades" : "companies"}`;
  const viewer = await requireViewer(back);
  const result = await undoNameMatch(viewer.stage, asPerson(viewer), id, kind, String(formData.get("from") ?? ""));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}
