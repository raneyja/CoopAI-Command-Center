"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { failQuery } from "@/lib/notices";
import { inviteNotice } from "@/lib/mail";
import { appPublicOrigin } from "@/lib/origin";
import {
  assignProjectsRecord,
  cancelCustomerPersonInviteRecord,
  inviteCustomerPersonRecord,
  removeCustomerPersonRecord,
  resendCustomerPersonInviteRecord,
  restoreCustomerPersonRecord,
  revokeCustomerPersonRecord,
  setCustomerRoleRecord,
  suspendCustomerPersonRecord,
} from "@/lib/store";
import type { Fail, Ok } from "@/lib/types";
import { currentViewer } from "@/lib/viewer";

export async function invitePerson(formData: FormData) {
  const viewer = await requireViewer();
  const result = await inviteCustomerPersonRecord(
    viewer.stage,
    viewer,
    {
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      role: String(formData.get("role") ?? ""),
    },
    appPublicOrigin(),
  );
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`/people?${failQuery(result)}`);
  redirect(`/people?n=${inviteNotice(result.sent === true, false)}`);
}

export async function resendPersonInvite(formData: FormData) {
  const viewer = await requireViewer();
  const result = await resendCustomerPersonInviteRecord(viewer.stage, viewer, String(formData.get("inviteId") ?? ""), appPublicOrigin());
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`/people?${failQuery(result)}`);
  redirect(`/people?n=${inviteNotice(result.sent === true, true)}`);
}

export async function cancelPersonInvite(formData: FormData) {
  const viewer = await requireViewer();
  const result = await cancelCustomerPersonInviteRecord(viewer.stage, viewer, String(formData.get("inviteId") ?? ""));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`/people?${failQuery(result)}`);
  redirect("/people");
}

export async function changePersonRole(formData: FormData) {
  const viewer = await requireViewer();
  const result = await setCustomerRoleRecord(viewer.stage, viewer, String(formData.get("email") ?? ""), String(formData.get("role") ?? ""));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`/people?${failQuery(result)}`);
  redirect("/people");
}

export async function assignPersonProjects(formData: FormData) {
  const viewer = await requireViewer();
  const projectIds = formData.getAll("projectId").map((value) => String(value));
  const result = await assignProjectsRecord(viewer.stage, viewer, String(formData.get("email") ?? ""), projectIds);
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`/people?${failQuery(result)}`);
  redirect("/people");
}

export async function removeCustomerPerson(formData: FormData) {
  const viewer = await requireViewer();
  const result = await removeCustomerPersonRecord(viewer.stage, viewer, String(formData.get("email") ?? ""));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`/people?${failQuery(result)}`);
  redirect("/people");
}

export async function invitePersonNow(formData: FormData): Promise<Ok | Fail> {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false, code: "sign-in" };
  const result = await inviteCustomerPersonRecord(
    viewer.stage,
    viewer,
    {
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      role: String(formData.get("role") ?? ""),
    },
    appPublicOrigin(),
  );
  revalidatePath("/", "layout");
  if (!result.ok) return result;
  if (result.sent !== true) return { ok: false, code: "invite-saved" };
  return { ok: true };
}

export async function resendPersonInviteNow(formData: FormData): Promise<Ok | Fail> {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false, code: "sign-in" };
  const result = await resendCustomerPersonInviteRecord(viewer.stage, viewer, String(formData.get("inviteId") ?? ""), appPublicOrigin());
  revalidatePath("/", "layout");
  if (!result.ok) return result;
  if (result.sent !== true) return { ok: false, code: "invite-saved" };
  return { ok: true };
}

export async function revokePersonInviteNow(formData: FormData): Promise<Ok | Fail> {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false, code: "sign-in" };
  const result = await cancelCustomerPersonInviteRecord(viewer.stage, viewer, String(formData.get("inviteId") ?? ""));
  revalidatePath("/", "layout");
  return result;
}

export async function changePersonRoleNow(formData: FormData): Promise<Ok | Fail> {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false, code: "sign-in" };
  const result = await setCustomerRoleRecord(viewer.stage, viewer, String(formData.get("email") ?? ""), String(formData.get("role") ?? ""));
  revalidatePath("/", "layout");
  return result;
}

export async function assignPersonProjectsNow(formData: FormData): Promise<Ok | Fail> {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false, code: "sign-in" };
  const projectIds = formData.getAll("projectId").map((value) => String(value));
  const result = await assignProjectsRecord(viewer.stage, viewer, String(formData.get("email") ?? ""), projectIds);
  revalidatePath("/", "layout");
  return result;
}

export async function suspendPersonNow(formData: FormData): Promise<Ok | Fail> {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false, code: "sign-in" };
  const result = await suspendCustomerPersonRecord(viewer.stage, viewer, String(formData.get("email") ?? ""));
  revalidatePath("/", "layout");
  return result;
}

export async function restorePersonNow(formData: FormData): Promise<Ok | Fail> {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false, code: "sign-in" };
  const result = await restoreCustomerPersonRecord(viewer.stage, viewer, String(formData.get("email") ?? ""));
  revalidatePath("/", "layout");
  return result;
}

export async function revokePersonNow(formData: FormData): Promise<Ok | Fail> {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false, code: "sign-in" };
  const result = await revokeCustomerPersonRecord(viewer.stage, viewer, String(formData.get("email") ?? ""));
  revalidatePath("/", "layout");
  return result;
}

async function requireViewer() {
  const viewer = await currentViewer();
  if (!viewer) redirect("/sign-in");
  return viewer;
}
