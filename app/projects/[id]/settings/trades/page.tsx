import { addTrade, renameTrade } from "@/app/actions";
import { EditScope, NameEdit } from "@/components/NameEdit";
import { first, Notice } from "@/components/Notice";
import { MatchedNames } from "@/components/MatchedNames";
import { SettingsFrame } from "@/components/SettingsFrame";
import { openManagedProject } from "@/lib/project-page";

export default async function TradesPage({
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
    <SettingsFrame projectId={project.id} projectName={project.name} tab="trades">
      <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} added={first(query.added)} skipped={first(query.skipped)} what={first(query.what)} />
      <section className="card">
        <h2>Trades</h2>
        {project.trades.length === 0 ? (
          <p>No trades on this project.</p>
        ) : (
          <EditScope>
            <ul className="tree">
              {project.trades.map((trade) => (
                <li className="place" key={trade}>
                  <NameEdit
                    id={trade}
                    name={trade}
                    action={renameTrade}
                    fields={{ projectId: project.id, from: trade }}
                    canEdit={role === "admin"}
                  />
                </li>
              ))}
            </ul>
          </EditScope>
        )}
        {role === "admin" ? (
          <form action={addTrade} className="add-place stack">
            <input type="hidden" name="projectId" value={project.id} />
            <label className="entry wide">
              <span>Trade</span>
              <textarea name="name" required rows={3} />
            </label>
            <p className="hint">A comma or a new line separates names.</p>
            <div className="form-actions">
              <button className="primary">Add</button>
            </div>
          </form>
        ) : (
          <p>An admin changes the trades on this project.</p>
        )}
      </section>
      <MatchedNames project={project} kind="trade" admin={role === "admin"} />
    </SettingsFrame>
  );
}
