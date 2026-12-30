import Link from "next/link";
import { createBoard } from "@/app/dashboard-actions";
import { first, Notice } from "@/components/Notice";
import { openProject } from "@/lib/project-page";
import { projectDashboards } from "@/lib/store";

export default async function DashboardsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const opened = await openProject(id);
  if (!opened) return null;
  const { project, role, viewer } = opened;
  const boards = await projectDashboards(viewer.stage, viewer, project.id);
  const canSave = role === "admin" || role === "member" || role === "standard";
  return (
    <>
      <h1>Dashboards</h1>
      <p className="sub">{project.name}</p>
      <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} />
      {boards.length === 0 ? <p>No dashboards on this project.</p> : null}
      <div className="preset-grid">
        {boards.map((dashboard) => (
          <Link key={dashboard.id} className="card preset" href={`/projects/${project.id}/dashboards/${dashboard.id}`}>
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
          <input type="hidden" name="projectId" value={project.id} />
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
    </>
  );
}
