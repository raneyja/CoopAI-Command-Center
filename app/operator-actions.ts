"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { failQuery } from "@/lib/notices";
import { appOrigin, inviteNotice } from "@/lib/mail";
import {
  addOperatorRecord,
  cancelCustomerInviteRecord,
  createCustomerAccount,
  inviteCustomerAdminRecord,
  removeOperatorRecord,
  resendCustomerInviteRecord,
  saveSubscriptionRecord,
} from "@/lib/store";
import type { Fail, Person } from "@/lib/types";
import { currentViewer, type Viewer } from "@/lib/viewer";

export async function createCustomer(formData: FormData) {
  const viewer = await requireViewer("/operator");
  const result = await createCustomerAccount(viewer.stage, asPerson(viewer), String(formData.get("name") ?? ""));
  revalidatePath("/operator");
  if (!result.ok) redirect(`/operator?${failQuery(result)}`);
  redirect(`/operator/customers/${result.id}?n=customer-created`);
}

export async function saveSubscription(formData: FormData) {
  const id = String(formData.get("customerId") ?? "");
  const back = `/operator/customers/${id}`;
  const viewer = await requireViewer(back);
  const result = await saveSubscriptionRecord(viewer.stage, asPerson(viewer), id, {
    startDate: String(formData.get("startDate") ?? ""),
    endDate: String(formData.get("endDate") ?? ""),
    seats: String(formData.get("seats") ?? ""),
    status: String(formData.get("status") ?? ""),
  });
  revalidatePath(back);
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(`${back}?n=subscription-saved`);
}

export async function inviteCustomerAdmin(formData: FormData) {
  const id = String(formData.get("customerId") ?? "");
  const back = `/operator/customers/${id}`;
  const viewer = await requireViewer(back);
  const result = await inviteCustomerAdminRecord(
    viewer.stage,
    asPerson(viewer),
    id,
    {
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
    },
    await requestOrigin(),
  );
  revalidatePath(back);
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(`${back}?n=${inviteNotice(result.sent === true, false)}`);
}

export async function resendCustomerInvite(formData: FormData) {
  const id = String(formData.get("customerId") ?? "");
  const back = `/operator/customers/${id}`;
  const viewer = await requireViewer(back);
  const result = await resendCustomerInviteRecord(
    viewer.stage,
    asPerson(viewer),
    id,
    String(formData.get("inviteId") ?? ""),
    await requestOrigin(),
  );
  revalidatePath(back);
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(`${back}?n=${inviteNotice(result.sent === true, true)}`);
}

export async function cancelCustomerInvite(formData: FormData) {
  const id = String(formData.get("customerId") ?? "");
  const back = `/operator/customers/${id}`;
  const viewer = await requireViewer(back);
  const result = await cancelCustomerInviteRecord(viewer.stage, asPerson(viewer), id, String(formData.get("inviteId") ?? ""));
  revalidatePath(back);
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

export async function addOperator(formData: FormData) {
  const viewer = await requireViewer("/operator/operators");
  const result = await addOperatorRecord(viewer.stage, asPerson(viewer), {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
  });
  revalidatePath("/operator/operators");
  if (!result.ok) redirect(`/operator/operators?${failQuery(result)}`);
  redirect("/operator/operators?n=operator-added");
}

export async function removeOperator(formData: FormData) {
  const viewer = await requireViewer("/operator/operators");
  const result = await removeOperatorRecord(viewer.stage, asPerson(viewer), String(formData.get("email") ?? ""));
  revalidatePath("/operator/operators");
  if (!result.ok) redirect(`/operator/operators?${failQuery(result)}`);
  redirect("/operator/operators?n=operator-removed");
}

async function requireViewer(back: string) {
  const viewer = await currentViewer();
  if (!viewer) redirect(`${back}?${failQuery({ ok: false, code: "sign-in" } satisfies Fail)}`);
  return viewer;
}

function asPerson(viewer: Viewer): Person {
  return { sub: viewer.sub, email: viewer.email, name: viewer.name };
}

async function requestOrigin() {
  const header = await headers();
  return appOrigin(header.get("x-forwarded-host") ?? header.get("host"), header.get("x-forwarded-proto"));
}
