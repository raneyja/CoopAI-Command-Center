"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { failQuery } from "@/lib/notices";
import { confirmInviteRecord, confirmPendingInviteRecord } from "@/lib/store";
import { currentViewer } from "@/lib/viewer";

export async function confirmInvite(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const pending = String(formData.get("pending") ?? "") === "1";
  const back = pending ? "/invite/pending" : `/invite/${token}`;
  const viewer = await currentViewer();
  if (!viewer) redirect(back);
  const result = pending
    ? await confirmPendingInviteRecord(viewer.stage, viewer)
    : await confirmInviteRecord(viewer.stage, viewer, token);
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  revalidatePath("/", "layout");
  redirect("/account?setup=1");
}
