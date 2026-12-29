"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { failQuery } from "@/lib/notices";
import { appOrigin, inviteNotice } from "@/lib/mail";
import {
  assignProjectsRecord,
  cancelCustomerPersonInviteRecord,
  inviteCustomerPersonRecord,
  removeCustomerPersonRecord,
  resendCustomerPersonInviteRecord,
  setCustomerRoleRecord,
} from "@/lib/store";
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
    await requestOrigin(),
  );
  revalidatePath("/people");
  if (!result.ok) redirect(`/people?${failQuery(result)}`);
  redirect(`/people?n=${inviteNotice(result.sent === true, false)}`);
}

export async function resendPersonInvite(formData: FormData) {
  const viewer = await requireViewer();
  const result = await resendCustomerPersonInviteRecord(viewer.stage, viewer, String(formData.get("inviteId") ?? ""), await requestOrigin());
  revalidatePath("/people");
  if (!result.ok) redirect(`/people?${failQuery(result)}`);
  redirect(`/people?n=${inviteNotice(result.sent === true, true)}`);
}

export async function cancelPersonInvite(formData: FormData) {
  const viewer = await requireViewer();
  const result = await cancelCustomerPersonInviteRecord(viewer.stage, viewer, String(formData.get("inviteId") ?? ""));
  revalidatePath("/people");
  if (!result.ok) redirect(`/people?${failQuery(result)}`);
  redirect("/people");
}

export async function changePersonRole(formData: FormData) {
  const viewer = await requireViewer();
  const result = await setCustomerRoleRecord(viewer.stage, viewer, String(formData.get("email") ?? ""), String(formData.get("role") ?? ""));
  revalidatePath("/people");
  if (!result.ok) redirect(`/people?${failQuery(result)}`);
  redirect("/people");
}

export async function assignPersonProjects(formData: FormData) {
  const viewer = await requireViewer();
  const projectIds = formData.getAll("projectId").map((value) => String(value));
  const result = await assignProjectsRecord(viewer.stage, viewer, String(formData.get("email") ?? ""), projectIds);
  revalidatePath("/people");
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

async function requireViewer() {
  const viewer = await currentViewer();
  if (!viewer) redirect("/?n=sign-in");
  return viewer;
}

async function requestOrigin() {
  const header = await headers();
  return appOrigin(header.get("x-forwarded-host") ?? header.get("host"), header.get("x-forwarded-proto"));
}
