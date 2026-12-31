import { addCompany, renameCompany } from "@/app/actions";
import { EditScope, NameEdit } from "@/components/NameEdit";
import { first, Notice } from "@/components/Notice";
import { MatchedNames } from "@/components/MatchedNames";
import { SettingsFrame } from "@/components/SettingsFrame";
import { openManagedProject } from "@/lib/project-page";

export default async function CompaniesPage({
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
  return (
    <SettingsFrame projectId={project.id} projectName={project.name} tab="companies">
      <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} added={first(query.added)} skipped={first(query.skipped)} what={first(query.what)} />
      <section className="card">
        <h2>Companies</h2>
        {project.companies.length === 0 ? (
          <p>No companies on this project.</p>
        ) : (
          <EditScope>
            <ul className="tree">
              {project.companies.map((company) => (
                <li className="place" key={company}>
                  <NameEdit
                    id={company}
                    name={company}
                    action={renameCompany}
                    fields={{ projectId: project.id, from: company }}
                    canEdit={role === "admin"}
                  />
                </li>
              ))}
            </ul>
          </EditScope>
        )}
        {role === "admin" ? (
          <form action={addCompany} className="add-place stack">
            <input type="hidden" name="projectId" value={project.id} />
            <label className="entry wide">
              <span>Company</span>
              <textarea name="name" required rows={3} />
            </label>
            <p className="hint">A comma or a new line separates names.</p>
            <div className="form-actions">
              <button className="primary">Add</button>
            </div>
          </form>
        ) : (
          <p>An admin changes the companies on this project.</p>
        )}
      </section>
      <MatchedNames project={project} kind="company" admin={role === "admin"} />
    </SettingsFrame>
  );
}
