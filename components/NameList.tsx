import { renameCompany, renameTrade, undoMatch } from "@/app/actions";
import { decideName } from "@/app/import-actions";
import { EditScope, NameEdit } from "@/components/NameEdit";
import { alikePairs, settingsNameRows, undecidedLine } from "@/lib/name-match";
import type { NameKind, Project } from "@/lib/types";

/** Companies or trades, with the match choice on the look-alike name itself. */
export function NameList({ project, kind, admin }: { project: Project; kind: NameKind; admin: boolean }) {
  const rows = settingsNameRows(project, kind);
  const names = kind === "company" ? project.companies : project.trades;
  const note = undecidedLine(kind, alikePairs(project, kind, names).length);
  const back = `/projects/${project.id}/settings/${kind === "company" ? "companies" : "trades"}`;
  const same = kind === "company" ? "Same company" : "Same trade";
  if (rows.length === 0) return <p>{kind === "company" ? "No companies on this project." : "No trades on this project."}</p>;
  return (
    <>
      {note ? <p className="hint name-twice">{note}</p> : null}
      <EditScope>
        <ul className="tree">
          {rows.map((row) => (
            <li className="place" key={row.name}>
              <NameEdit
                id={row.name}
                name={row.name}
                action={kind === "company" ? renameCompany : renameTrade}
                fields={{ projectId: project.id, from: row.name }}
                canEdit={admin}
              />
              {row.looksLike ? (
                <div className="name-match">
                  <span className="hint">Looks like {row.looksLike}</span>
                  {admin ? (
                    <>
                      <MatchButton projectId={project.id} back={back} kind={kind} raw={row.name} to={row.looksLike} keep label={same} />
                      <MatchButton projectId={project.id} back={back} kind={kind} raw={row.name} to={row.looksLike} keep={false} label="Keep separate" />
                    </>
                  ) : null}
                </div>
              ) : null}
              {row.alsoSeen.length ? (
                <div className="name-match">
                  <span className="hint">Also seen as: {row.alsoSeen.join(", ")}</span>
                  {admin
                    ? row.alsoSeen.map((from) => (
                        <form action={undoMatch} key={from}>
                          <input type="hidden" name="projectId" value={project.id} />
                          <input type="hidden" name="kind" value={kind} />
                          <input type="hidden" name="from" value={from} />
                          <button className="undo-link">Undo</button>
                        </form>
                      ))
                    : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </EditScope>
    </>
  );
}

function MatchButton({
  projectId,
  back,
  kind,
  raw,
  to,
  keep,
  label,
}: {
  projectId: string;
  back: string;
  kind: NameKind;
  raw: string;
  to: string;
  keep: boolean;
  label: string;
}) {
  return (
    <form action={decideName}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="raw" value={raw} />
      <input type="hidden" name="to" value={to} />
      <input type="hidden" name="keep" value={keep ? "yes" : "no"} />
      <button className="ghost">{label}</button>
    </form>
  );
}
