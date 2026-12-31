import { decideName } from "@/app/import-actions";
import type { NameSuggestion } from "@/lib/name-match";

/** Names that look like one company or trade. Nothing changes until a person chooses. */
export function NameSuggestions({ projectId, suggestions, canDecide, back = "" }: { projectId: string; suggestions: NameSuggestion[]; canDecide: boolean; back?: string }) {
  if (suggestions.length === 0) return null;
  return (
    <section className="card value-block" id="same-names">
      <h2>Names that look the same</h2>
      <p className="hint">These look like one company or trade spelled two ways. They stay separate until you match them.</p>
      <table className="sheet">
        <thead>
          <tr>
            <th>Name</th>
            <th>Looks like</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {suggestions.map((item) => (
            <tr key={`${item.kind}-${item.raw}-${item.to}`}>
              <td data-label="Name">
                <strong>{item.raw}</strong>
                <span className="hint"> · {item.kind === "company" ? "Company" : "Trade"}{item.onProject ? " already on this project" : " in this file"}</span>
              </td>
              <td data-label="Looks like">{item.to}</td>
              <td data-label="">
                {canDecide ? (
                  <div className="form-actions">
                    <Choice back={back} projectId={projectId} item={item} keep label={`Match to ${item.to}`} />
                    <Choice back={back} projectId={projectId} item={item} keep={false} label="Keep separate" />
                  </div>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Choice({ projectId, item, keep, label, back }: { projectId: string; item: NameSuggestion; keep: boolean; label: string; back: string }) {
  return (
    <form action={decideName}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="kind" value={item.kind} />
      <input type="hidden" name="raw" value={item.raw} />
      <input type="hidden" name="to" value={item.to} />
      <input type="hidden" name="keep" value={keep ? "yes" : "no"} />
      <button className={keep ? "primary" : "ghost"}>{label}</button>
    </form>
  );
}
