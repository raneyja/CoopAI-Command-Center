"use server";

import { actDoor } from "@/lib/door-client";
import { currentStaff } from "@/lib/session";

async function staffOrFail() {
  const staff = await currentStaff();
  if (!staff) return null;
  return staff;
}

export async function createCustomerNow(formData: FormData) {
  const staff = await staffOrFail();
  if (!staff) return { ok: false as const, code: "refused" };
  return actDoor(staff, { ask: "create-customer", name: String(formData.get("name") ?? "") });
}

export async function saveSubscriptionNow(formData: FormData) {
  const staff = await staffOrFail();
  if (!staff) return { ok: false as const, code: "refused" };
  return actDoor(staff, {
    ask: "save-subscription",
    id: String(formData.get("id") ?? ""),
    startDate: String(formData.get("startDate") ?? ""),
    endDate: String(formData.get("endDate") ?? ""),
    seats: String(formData.get("seats") ?? ""),
    status: String(formData.get("status") ?? ""),
  });
}

export async function inviteNow(formData: FormData) {
  const staff = await staffOrFail();
  if (!staff) return { ok: false as const, code: "refused" };
  return actDoor(staff, {
    ask: "invite",
    id: String(formData.get("id") ?? ""),
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    role: String(formData.get("role") ?? ""),
  });
}

export async function resendInviteNow(formData: FormData) {
  const staff = await staffOrFail();
  if (!staff) return { ok: false as const, code: "refused" };
  return actDoor(staff, { ask: "resend-invite", id: String(formData.get("id") ?? ""), inviteId: String(formData.get("inviteId") ?? "") });
}

export async function revokeInviteNow(formData: FormData) {
  const staff = await staffOrFail();
  if (!staff) return { ok: false as const, code: "refused" };
  return actDoor(staff, { ask: "revoke-invite", id: String(formData.get("id") ?? ""), inviteId: String(formData.get("inviteId") ?? "") });
}

export async function changeRoleNow(formData: FormData) {
  const staff = await staffOrFail();
  if (!staff) return { ok: false as const, code: "refused" };
  return actDoor(staff, {
    ask: "change-role",
    id: String(formData.get("id") ?? ""),
    email: String(formData.get("email") ?? ""),
    role: String(formData.get("role") ?? ""),
  });
}

export async function saveProjectsNow(formData: FormData) {
  const staff = await staffOrFail();
  if (!staff) return { ok: false as const, code: "refused" };
  return actDoor(staff, {
    ask: "assign-projects",
    id: String(formData.get("id") ?? ""),
    email: String(formData.get("email") ?? ""),
    projectIds: formData.getAll("projectId").map((value) => String(value)),
  } as Record<string, unknown> & { ask: string });
}

export async function suspendNow(formData: FormData) {
  const staff = await staffOrFail();
  if (!staff) return { ok: false as const, code: "refused" };
  return actDoor(staff, { ask: "suspend", id: String(formData.get("id") ?? ""), email: String(formData.get("email") ?? "") });
}

export async function restoreNow(formData: FormData) {
  const staff = await staffOrFail();
  if (!staff) return { ok: false as const, code: "refused" };
  return actDoor(staff, { ask: "restore", id: String(formData.get("id") ?? ""), email: String(formData.get("email") ?? "") });
}

export async function revokeNow(formData: FormData) {
  const staff = await staffOrFail();
  if (!staff) return { ok: false as const, code: "refused" };
  return actDoor(staff, { ask: "revoke", id: String(formData.get("id") ?? ""), email: String(formData.get("email") ?? "") });
}

export async function addTeammateNow(formData: FormData) {
  const staff = await staffOrFail();
  if (!staff) return { ok: false as const, code: "refused" };
  return actDoor(staff, { ask: "add-teammate", name: String(formData.get("name") ?? ""), email: String(formData.get("email") ?? "") });
}

export async function removeTeammateNow(formData: FormData) {
  const staff = await staffOrFail();
  if (!staff) return { ok: false as const, code: "refused" };
  return actDoor(staff, { ask: "remove-teammate", email: String(formData.get("email") ?? "") });
}
