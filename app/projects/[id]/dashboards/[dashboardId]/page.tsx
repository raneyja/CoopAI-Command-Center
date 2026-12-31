import { notFound } from "next/navigation";
import { DashboardBoard } from "@/components/DashboardBoard";
import { first, Notice } from "@/components/Notice";
import { dashboardCharts } from "@/lib/chat/dashboard";
import { openProjectRows } from "@/lib/project-page";
import { loadHistory, savedBy } from "@/lib/store";

export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; dashboardId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id, dashboardId } = await params;
  const query = await searchParams;
  const opened = await openProjectRows(id);
  if (!opened) return null;
  const { project, role, viewer } = opened;
  const dashboard = project.dashboards.find((item) => item.id === dashboardId);
  if (!dashboard || !savedBy(dashboard, viewer)) notFound();
  const charts = await dashboardCharts([project], dashboard.charts, () => loadHistory(viewer.stage, viewer, [project]));
  return (
    <>
      <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} />
      <DashboardBoard
        projectId={project.id}
        dashboard={dashboard}
        charts={charts}
        canSave={role === "admin" || role === "member" || role === "standard"}
        base={`/projects/${project.id}/assistant`}
        library={`/projects/${project.id}/dashboards`}
      />
    </>
  );
}
