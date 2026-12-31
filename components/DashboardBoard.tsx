import Link from "next/link";
import { dropBoard, dropChart } from "@/app/dashboard-actions";
import { AnswerCard } from "@/components/AnswerCard";
import { LaterChart } from "@/components/LaterChart";
import type { Answer } from "@/lib/answer-types";
import type { Dashboard } from "@/lib/types";

export function DashboardBoard({
  projectId,
  dashboard,
  charts,
  canSave,
  base,
  library,
}: {
  projectId: string;
  dashboard: Dashboard;
  charts: { id: string; title: string; answer: Answer | null }[];
  canSave: boolean;
  base: string;
  library: string;
}) {
  return (
    <>
      <h1>{dashboard.name}</h1>
      <p className="sub">{dashboard.owner}</p>
      {charts.length === 0 ? <p>No charts on this dashboard yet. Save an answer to add one.</p> : null}
      <div className="chart-grid">
        {charts.map((chart) => (
          <article className="card chart-tile" key={chart.id}>
            <h2>{chart.title}</h2>
            {chart.answer ? (
              <AnswerCard answer={chart.answer} base={base} bare />
            ) : (
              <LaterChart projectId={projectId} dashboardId={dashboard.id} chartId={chart.id} base={base} />
            )}
            {canSave ? (
              <form action={dropChart}>
                <input type="hidden" name="projectId" value={projectId} />
                <input type="hidden" name="dashboardId" value={dashboard.id} />
                <input type="hidden" name="chartId" value={chart.id} />
                <button className="ghost" type="submit">
                  Remove chart
                </button>
              </form>
            ) : null}
          </article>
        ))}
      </div>
      <p>
        <Link href={library}>Back to dashboards</Link>
      </p>
      {canSave ? (
        <form action={dropBoard}>
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="dashboardId" value={dashboard.id} />
          <button className="ghost" type="submit">
            Remove dashboard
          </button>
        </form>
      ) : null}
    </>
  );
}
