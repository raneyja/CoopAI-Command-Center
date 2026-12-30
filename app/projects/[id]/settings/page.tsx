import Link from "next/link";
import { deleteProject, updateProject } from "@/app/actions";
import { first, Notice } from "@/components/Notice";
import { SettingsFrame } from "@/components/SettingsFrame";
import { summarizePlaces } from "@/lib/locations";
import { openManagedProject } from "@/lib/project-page";
import { timeZoneLabel, TIME_ZONES } from "@/lib/setup";

export default async function GeneralSettings({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const opened = await openManagedProject(id);
  if (!opened) return null;
  const { project, role } = opened;
  const canManage = role === "admin";
  const trades = project.trades.length === 0 ? "None yet" : `${project.trades.length} ${project.trades.length === 1 ? "trade" : "trades"}`;
  const companies =
    project.companies.length === 0
      ? "None yet"
      : `${project.companies.length} ${project.companies.length === 1 ? "company" : "companies"}`;

  return (
    <SettingsFrame projectId={project.id} projectName={project.name} tab="general">
      <Notice
        n={first(query.n)}
        name={first(query.name)}
        child={first(query.child)}
        parent={first(query.parent)}
        structure={first(query.structure)}
      />
      <div className="settings-grid">
        <section className="card">
          <h2>Project</h2>
          {canManage ? (
          <>
          <form action={updateProject}>
            <input type="hidden" name="projectId" value={project.id} />
            <label className="entry">
              <span>Name</span>
              <input name="name" defaultValue={project.name} required maxLength={80} />
            </label>
            <label className="entry">
              <span>Owner</span>
              <input name="owner" defaultValue={project.owner} maxLength={80} />
            </label>
            <label className="entry">
              <span>Time zone</span>
              <select name="timeZone" defaultValue={project.timeZone}>
                {TIME_ZONES.map((zone) => (
                  <option key={zone.id} value={zone.id}>
                    {zone.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-actions">
              <button className="primary">Save</button>
            </div>
          </form>
          <form action={deleteProject}>
            <input type="hidden" name="projectId" value={project.id} />
            <label className="check">
              <input type="checkbox" name="confirm" value="yes" required />
              <span>Remove the project and its places.</span>
            </label>
            <button className="ghost">Delete this project</button>
          </form>
          </>
          ) : (
            <>
              <p><span className="hint">Name</span><br />{project.name}</p>
              <p><span className="hint">Owner</span><br />{project.owner || "—"}</p>
              <p><span className="hint">Time zone</span><br />{timeZoneLabel(project.timeZone)}</p>
              <p>An admin changes this project.</p>
            </>
          )}
        </section>
        <section className="card">
          <h2>Project structure</h2>
          <table className="sheet">
            <thead>
              <tr>
                <th>List</th>
                <th>Items</th>
                <th>Needs review</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td data-label="List">Locations</td>
                <td data-label="Items">
                  <Link href={`/projects/${project.id}/settings/locations`}>{summarizePlaces(project)}</Link>
                </td>
                <td data-label="Needs review">—</td>
              </tr>
              <tr>
                <td data-label="List">Trades</td>
                <td data-label="Items">
                  <Link href={`/projects/${project.id}/settings/trades`}>{trades}</Link>
                </td>
                <td data-label="Needs review">—</td>
              </tr>
              <tr>
                <td data-label="List">Companies</td>
                <td data-label="Items">
                  <Link href={`/projects/${project.id}/settings/companies`}>{companies}</Link>
                </td>
                <td data-label="Needs review">—</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section className="card wide">
          <h2>Sources</h2>
          <p>No sources connected.</p>
          <p>
            <Link className="ghost" href={`/projects/${project.id}/sources`}>
              Manage sources
            </Link>
          </p>
        </section>
      </div>
    </SettingsFrame>
  );
}
