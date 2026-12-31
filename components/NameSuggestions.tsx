import { decideName } from "@/app/import-actions";
import type { NameSuggestion } from "@/lib/name-match";

/** Names that look like one company or trade. Nothing changes until an admin chooses. */
export function NameSuggestions({ projectId, suggestions, canDecide, back = "" }: { projectId: string; suggestions: NameSuggestion[]; canDecide: boolean; back?: string }) {
  if (suggestions.length === 0) return null;
  return (
    <section className="card" id="same-names">
      <ul className="tree">
        {suggestions.map((item) => (
          <li className="place" key={`${item.kind}-${item.raw}-${item.to}`}>
            <div className="place-name">
              <strong>{item.raw}</strong>
            </div>
            <div className="name-match">
              <span className="hint">Looks like {item.to}</span>
              {canDecide ? (
                <>
                  <Choice back={back} projectId={projectId} item={item} keep label={item.kind === "company" ? "Same company" : "Same trade"} />
                  <Choice back={back} projectId={projectId} item={item} keep={false} label="Keep separate" />
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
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
      <button className="ghost">{label}</button>
    </form>
  );
}
