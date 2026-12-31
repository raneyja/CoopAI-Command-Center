import { deleteProject, updateProject } from "@/app/actions";
import { JobOverview } from "@/components/JobOverview";
import { first, Notice } from "@/components/Notice";
import { SettingsFrame } from "@/components/SettingsFrame";
import { jobOverview } from "@/lib/job-overview";
import { openManagedProject } from "@/lib/project-page";
import { isoToday } from "@/lib/quality";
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
  const overview = jobOverview(project, isoToday());

  return (
    <SettingsFrame projectId={project.id} projectName={project.name} tab="general">
      <Notice
        n={first(query.n)}
        name={first(query.name)}
        child={first(query.child)}
        parent={first(query.parent)}
        structure={first(query.structure)}
      />
      <JobOverview
        projectId={project.id}
        overview={overview}
        canManage={canManage}
        projectForm={
          canManage ? (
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
          ) : (
            <>
              <p>
                <span className="hint">Name</span>
                <br />
                {project.name}
              </p>
              <p>
                <span className="hint">Owner</span>
                <br />
                {project.owner || "—"}
              </p>
              <p>
                <span className="hint">Time zone</span>
                <br />
                {timeZoneLabel(project.timeZone)}
              </p>
              <p>An admin changes this project.</p>
            </>
          )
        }
        deleteForm={
          <form action={deleteProject}>
            <input type="hidden" name="projectId" value={project.id} />
            <label className="check">
              <input type="checkbox" name="confirm" value="yes" required />
              <span>Remove the project and its places.</span>
            </label>
            <button className="ghost">Delete this project</button>
          </form>
        }
      />
    </SettingsFrame>
  );
}
