import { keepChart } from "@/app/dashboard-actions";
import type { Dashboard, SavedCall } from "@/lib/types";

export function SaveChart({
  projectId,
  question,
  calls = [],
  dashboards,
}: {
  projectId: string;
  question: string;
  calls?: SavedCall[];
  dashboards: Dashboard[];
}) {
  return (
    <form action={keepChart} className="save-plain">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="question" value={question} />
      <input type="hidden" name="calls" value={JSON.stringify(calls)} />
      <label className="entry">
        <span>Chart name</span>
        <input name="title" required maxLength={80} defaultValue={question.slice(0, 80)} />
      </label>
      <label className="entry">
        <span>Dashboard</span>
        <select name="dashboardId" defaultValue="">
          <option value="">New dashboard</option>
          {dashboards.map((dashboard) => (
            <option key={dashboard.id} value={dashboard.id}>
              {dashboard.name}
            </option>
          ))}
        </select>
      </label>
      <label className="entry">
        <span>New dashboard name</span>
        <span className="save-field">
          <input name="dashboardName" maxLength={80} placeholder="Weekly" defaultValue="" />
          <button className="save-word" type="submit">
            Save
          </button>
        </span>
      </label>
      <p className="hint">The chart uses the current file each time you open it.</p>
    </form>
  );
}
