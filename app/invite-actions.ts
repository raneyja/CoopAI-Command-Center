"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { failQuery } from "@/lib/notices";
import { confirmInviteRecord } from "@/lib/store";
import { currentViewer } from "@/lib/viewer";

export async function confirmInvite(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const back = `/invite/${token}`;
  const viewer = await currentViewer();
  if (!viewer) redirect(back);
  const result = await confirmInviteRecord(viewer.stage, viewer, token);
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  revalidatePath("/", "layout");
  redirect("/");
}
