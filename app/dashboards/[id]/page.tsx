import { notFound } from "next/navigation";
import { DashboardBoard } from "@/components/DashboardBoard";
import { LockedWork } from "@/components/LockedWork";
import { first, Notice } from "@/components/Notice";
import { Shell } from "@/components/Shell";
import { dashboardCharts } from "@/lib/chat/dashboard";
import { seatWord, shellPerson } from "@/lib/shell-person";
import { customerSeat, listChats, loadHistory, portfolioDashboards, savedBy, subscriptionLock } from "@/lib/store";
import { visibleProjectsWithRows } from "@/lib/project-page";
import { redirect } from "next/navigation";
import { coopaiSignInOn } from "@/lib/signin-config";

export default async function PortfolioDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const { viewer, projects } = await visibleProjectsWithRows();
  if (!viewer) {
    if (coopaiSignInOn()) redirect("/sign-in");
    return (
      <Shell viewerName="" projects={[]}>
        <h1>Sign in to open dashboards.</h1>
      </Shell>
    );
  }
  const lock = await subscriptionLock(viewer.stage, viewer);
  if (lock) return <LockedWork {...shellPerson(viewer)} sentence={lock.sentence} />;
  const dashboard = (await portfolioDashboards(viewer.stage, viewer)).find((item) => item.id === id);
  if (!dashboard || !savedBy(dashboard, viewer)) notFound();
  const [charts, seat, chats] = await Promise.all([
    dashboardCharts(projects, dashboard.charts, () => loadHistory(viewer.stage, viewer, projects)),
    customerSeat(viewer.stage, viewer),
    listChats(viewer.stage, viewer, ""),
  ]);
  const canSave = (seat?.role === "admin" || (seat?.role === "standard" && projects.length > 0)) && savedBy(dashboard, viewer);
  return (
    <Shell {...shellPerson(viewer, seatWord(seat?.role))} projects={projects.map((project) => ({ id: project.id, name: project.name }))} chats={chats}>
      <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} />
      <DashboardBoard projectId="" dashboard={dashboard} charts={charts} canSave={canSave} base="/" library="/dashboards" />
    </Shell>
  );
}
