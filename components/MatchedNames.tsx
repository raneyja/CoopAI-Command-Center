import { undoMatch } from "@/app/actions";
import { NameSuggestions } from "@/components/NameSuggestions";
import { alikePairs } from "@/lib/name-match";
import type { NameKind, Project } from "@/lib/types";

/** Look-alike names on the project, and the matches a person confirmed, which an admin can undo. */
export function MatchedNames({ project, kind, admin }: { project: Project; kind: NameKind; admin: boolean }) {
  const names = kind === "company" ? project.companies : project.trades;
  const back = `/projects/${project.id}/settings/${kind === "company" ? "companies" : "trades"}`;
  const suggestions = alikePairs(project, kind, names).map(([to, raw]) => ({ kind, raw, to, onProject: true }));
  const matches = (project.nameMatches ?? []).filter((match) => match.kind === kind);
  return (
    <>
      <NameSuggestions projectId={project.id} suggestions={suggestions} canDecide={admin} back={back} />
      {matches.length ? (
        <section className="card">
          <h2>Matched names</h2>
          <ul className="tree">
            {matches.map((match) => (
              <li className="place" key={match.from}>
                <span>{match.from} counts as {match.to}</span>
                {admin ? (
                  <form action={undoMatch}>
                    <input type="hidden" name="projectId" value={project.id} />
                    <input type="hidden" name="kind" value={kind} />
                    <input type="hidden" name="from" value={match.from} />
                    <button className="ghost">Undo</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
