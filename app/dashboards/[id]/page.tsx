import { notFound } from "next/navigation";
import { DashboardBoard } from "@/components/DashboardBoard";
import { LockedWork } from "@/components/LockedWork";
import { first, Notice } from "@/components/Notice";
import { Shell } from "@/components/Shell";
import { answerFor } from "@/lib/answer-model";
import { allowModelCall, heldAnswer } from "@/lib/model-limit";
import { operatorRailHref } from "@/lib/operator-page";
import { customerSeat, listChats, portfolioDashboards, savedBy, subscriptionLock } from "@/lib/store";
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
  const operatorHref = await operatorRailHref();
  const lock = await subscriptionLock(viewer.stage, viewer);
  if (lock) return <LockedWork viewerName={viewer.name} sentence={lock.sentence} operatorHref={operatorHref} />;
  const dashboard = (await portfolioDashboards(viewer.stage, viewer)).find((item) => item.id === id);
  if (!dashboard || !savedBy(dashboard, viewer)) notFound();
  const charts = await Promise.all(
    dashboard.charts.map(async (chart) => ({
      id: chart.id,
      title: chart.title,
      answer: (await allowModelCall(viewer.sub))
        ? await answerFor(projects, chart.question)
        : heldAnswer(chart.question),
    })),
  );
  const seat = await customerSeat(viewer.stage, viewer);
  const canSave = (seat?.role === "admin" || (seat?.role === "standard" && projects.length > 0)) && savedBy(dashboard, viewer);
  const chats = await listChats(viewer.stage, viewer, "");
  return (
    <Shell viewerName={viewer.name} projects={projects.map((project) => ({ id: project.id, name: project.name }))} chats={chats} operatorHref={operatorHref}>
      <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} />
      <DashboardBoard projectId="" dashboard={dashboard} charts={charts} canSave={canSave} base="/" library="/dashboards" />
    </Shell>
  );
}
