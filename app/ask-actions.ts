"use server";

import { redirect } from "next/navigation";
import { rememberQuestion } from "@/lib/store";
import { currentViewer } from "@/lib/viewer";

export async function askQuestion(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const question = String(formData.get("question") ?? "").replace(/\s+/g, " ").trim().slice(0, 240);
  const back = projectId ? `/projects/${projectId}/assistant` : "/";
  const viewer = await currentViewer();
  if (!viewer) redirect("/?n=sign-in");
  if (!question) redirect(back);
  (await rememberQuestion(viewer.stage, viewer, projectId, question));
  redirect(`${back}?q=${encodeURIComponent(question)}`);
}
