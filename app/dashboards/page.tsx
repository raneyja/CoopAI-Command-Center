import Link from "next/link";
import { createBoard } from "@/app/dashboard-actions";
import { LockedWork } from "@/components/LockedWork";
import { first, Notice } from "@/components/Notice";
import { Shell } from "@/components/Shell";
import { operatorRailHref } from "@/lib/operator-page";
import { customerSeat, inviteOnly, listChats, portfolioDashboards, subscriptionLock } from "@/lib/store";
import { visibleProjects } from "@/lib/project-page";
import { redirect } from "next/navigation";
import { coopaiSignInOn } from "@/lib/signin-config";

export default async function PortfolioDashboardsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const { viewer, projects } = await visibleProjects();
  if (!viewer) {
    if (coopaiSignInOn()) redirect("/sign-in");
    return (
      <Shell viewerName="" projects={[]}>
        <h1>Sign in to open dashboards.</h1>
      </Shell>
    );
  }
  const operatorHref = await operatorRailHref();
  if (await inviteOnly(viewer.stage, viewer)) {
    return (
      <Shell viewerName={viewer.name} projects={[]} operatorHref={operatorHref}>
        <h1>CoopAI is invite only.</h1>
      </Shell>
    );
  }
  const lock = await subscriptionLock(viewer.stage, viewer);
  if (lock) return <LockedWork viewerName={viewer.name} sentence={lock.sentence} operatorHref={operatorHref} />;
  const boards = await portfolioDashboards(viewer.stage, viewer);
  const seat = await customerSeat(viewer.stage, viewer);
  const canSave = seat?.role === "admin" || (seat?.role === "standard" && projects.length > 0);
  const chats = await listChats(viewer.stage, viewer, "");
  return (
    <Shell viewerName={viewer.name} projects={projects.map((project) => ({ id: project.id, name: project.name }))} chats={chats} operatorHref={operatorHref}>
      <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} />
      <h1>Dashboards</h1>
      <p className="sub">Across the projects you can open</p>
      {boards.length === 0 ? <p>No dashboards yet.</p> : null}
      <div className="preset-grid">
        {boards.map((dashboard) => (
          <Link key={dashboard.id} className="card preset" href={`/dashboards/${dashboard.id}`}>
            <strong>{dashboard.name}</strong>
            <span>
              {dashboard.charts.length === 1 ? "1 chart" : `${dashboard.charts.length} charts`} · {dashboard.owner}
            </span>
          </Link>
        ))}
      </div>
      {canSave ? (
        <form action={createBoard} className="card save-chart">
          <h2>New dashboard</h2>
          <input type="hidden" name="projectId" value="" />
          <label className="entry">
            <span>Name</span>
            <input name="name" required maxLength={80} />
          </label>
          <button className="primary" type="submit">
            Create dashboard
          </button>
        </form>
      ) : (
        <p className="hint">Ask your admin to save a dashboard.</p>
      )}
    </Shell>
  );
}
