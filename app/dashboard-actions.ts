"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cleanSavedCalls } from "@/lib/chat/charts";
import { failQuery } from "@/lib/notices";
import { createDashboard, removeChart, removeDashboard, saveChart } from "@/lib/store";
import { currentViewer } from "@/lib/viewer";

export async function createBoard(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const back = projectId ? `/projects/${projectId}/dashboards` : "/dashboards";
  const viewer = await currentViewer();
  if (!viewer) redirect("/sign-in");
  const result = (await createDashboard(viewer.stage, viewer, projectId, String(formData.get("name") ?? "")));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(projectId ? `/projects/${projectId}/dashboards/${result.id}` : `/dashboards/${result.id}`);
}

export async function keepChart(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const question = String(formData.get("question") ?? "");
  const back = projectId ? `/projects/${projectId}/assistant?q=${encodeURIComponent(question)}` : `/?q=${encodeURIComponent(question)}`;
  const viewer = await currentViewer();
  if (!viewer) redirect("/sign-in");
  let dashboardId = String(formData.get("dashboardId") ?? "");
  if (!dashboardId) {
    const created = (await createDashboard(viewer.stage, viewer, projectId, String(formData.get("dashboardName") ?? "")));
    if (!created.ok) redirect(`${back}&${failQuery(created)}`);
    dashboardId = created.id;
  }
  const result = (await saveChart(viewer.stage, viewer, projectId, dashboardId, {
    title: String(formData.get("title") ?? ""),
    question,
    calls: cleanSavedCalls(String(formData.get("calls") ?? "")),
  }));
  const dest = projectId ? `/projects/${projectId}/dashboards/${dashboardId}` : `/dashboards/${dashboardId}`;
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}&${failQuery(result)}`);
  redirect(dest);
}

export async function dropChart(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const dashboardId = String(formData.get("dashboardId") ?? "");
  const back = projectId ? `/projects/${projectId}/dashboards/${dashboardId}` : `/dashboards/${dashboardId}`;
  const viewer = await currentViewer();
  if (!viewer) redirect("/sign-in");
  const result = (await removeChart(viewer.stage, viewer, projectId, dashboardId, String(formData.get("chartId") ?? "")));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

export async function dropBoard(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const dashboardId = String(formData.get("dashboardId") ?? "");
  const library = projectId ? `/projects/${projectId}/dashboards` : "/dashboards";
  const back = projectId ? `/projects/${projectId}/dashboards/${dashboardId}` : `/dashboards/${dashboardId}`;
  const viewer = await currentViewer();
  if (!viewer) redirect("/sign-in");
  const result = (await removeDashboard(viewer.stage, viewer, projectId, dashboardId));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(library);
}
