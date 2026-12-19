import Link from "next/link";
import { saveValueMap } from "@/app/import-actions";
import { PlaceMenus } from "@/components/PlaceMenus";
import { meaningLabel, valueRows } from "@/lib/import";
import { openProject } from "@/lib/project-page";
import type { Meaning } from "@/lib/types";

const MEANINGS: Meaning[] = ["open", "closed", "draft", "unknown"];

export default async function ValuesPage({ params }: { params: Promise<{ id: string }> }) {
  const opened = await openProject((await params).id);
  if (!opened) return null;
  const { project, role } = opened;
  const draft = project.draft;
  if (role === "viewer" || !draft) {
    return (
      <>
        <h1>Match values to this project</h1>
        <p>{role === "viewer" ? "An admin or a member imports a file." : "Upload a file first."}</p>
      </>
    );
  }
  const saved = project.datasets.find((item) => item.name.toLowerCase() === draft.datasetName.toLowerCase()) ?? null;
  const places = valueRows(draft, project, saved, "places");
  const statuses = valueRows(draft, project, saved, "statuses");
  const trades = valueRows(draft, project, saved, "trades");
  const companies = valueRows(draft, project, saved, "companies");
  const count = (rows: { needs: boolean }[]) => rows.filter((row) => row.needs).length;

  return (
    <>
      <h1>Match values to this project</h1>
      <p className="step">Step 3 of 3 · Values in your file that this project needs to place</p>
      <nav className="tab-row">
        <a href="#locations">Locations · {count(places) ? `${count(places)} to match` : "all matched"}</a>
        <a href="#statuses">Statuses · {count(statuses) ? `${count(statuses)} to match` : "all matched"}</a>
        <a href="#trades">Trades · {count(trades) ? `${count(trades)} to match` : "all matched"}</a>
        <a href="#companies">Companies · {count(companies) ? `${count(companies)} to match` : "all matched"}</a>
      </nav>
      <form action={saveValueMap}>
        <input type="hidden" name="projectId" value={project.id} />
        <section className="card value-block" id="locations">
          <h2>Locations</h2>
          {places.length === 0 ? <p className="hint">No location values in this file.</p> : null}
          {places.length > 0 && project.locations.length === 0 ? <p>Add places in settings, then match them here.</p> : null}
          {places.length > 0 ? (
            <table className="sheet">
              <thead>
                <tr>
                  <th>Value in your file</th>
                  <th>Records</th>
                  <th>Project location</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {places.map((row) => (
                  <tr key={row.raw}>
                    <td data-label="Value in your file">
                      <strong>{row.raw}</strong>
                      <input type="hidden" name="placeRaw" value={row.raw} />
                    </td>
                    <td data-label="Records">{row.count}</td>
                    <td data-label="Project location">
                      <PlaceMenus raw={row.raw} ranks={project.ranks} places={project.locations} resolved={row.resolved} />
                    </td>
                    <td data-label="">
                      <span className={row.needs ? "pill warn" : "pill ok"}>{row.needs ? "Needs a match" : "Matched"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>
        <section className="card value-block" id="statuses">
          <h2>Statuses</h2>
          {statuses.length === 0 ? <p className="hint">No status values in this file.</p> : null}
          {statuses.length > 0 ? (
            <ValueTable
              rows={statuses}
              prefix="status"
              label="Counts as"
              empty="Choose"
              choices={MEANINGS.map((meaning) => ({ value: meaning, label: meaningLabel(meaning) }))}
            />
          ) : null}
        </section>
        <section className="card value-block" id="trades">
          <h2>Trades</h2>
          {trades.length === 0 ? <p className="hint">No trade values in this file.</p> : null}
          {trades.length > 0 && project.trades.length === 0 ? <p>Add trades in settings, then match them here.</p> : null}
          {trades.length > 0 ? (
            <ValueTable
              rows={trades}
              prefix="trade"
              label="Project trade"
              empty="Leave unmatched"
              choices={project.trades.map((trade) => ({ value: trade, label: trade }))}
            />
          ) : null}
        </section>
        <section className="card value-block" id="companies">
          <h2>Companies</h2>
          {companies.length === 0 ? <p className="hint">No company values in this file.</p> : null}
          {companies.length > 0 && project.companies.length === 0 ? (
            <p>Add companies in settings, then match them here.</p>
          ) : null}
          {companies.length > 0 ? (
            <ValueTable
              rows={companies}
              prefix="company"
              label="Project company"
              empty="Leave unmatched"
              choices={project.companies.map((company) => ({ value: company, label: company }))}
            />
          ) : null}
        </section>
        <p className="hint">Unmatched records still import. Their location stays unmatched until you place it.</p>
        <div className="form-actions">
          <Link className="ghost" href={`/projects/${project.id}/sources/import/columns`}>
            Back
          </Link>
          <button className="primary" type="submit">
            Review import
          </button>
        </div>
      </form>
    </>
  );
}

function ValueTable({
  rows,
  prefix,
  label,
  empty,
  choices,
}: {
  rows: { raw: string; count: number; resolved: string; needs: boolean }[];
  prefix: string;
  label: string;
  empty: string;
  choices: { value: string; label: string }[];
}) {
  return (
    <table className="sheet">
      <thead>
        <tr>
          <th>Value in your file</th>
          <th>Records</th>
          <th>{label}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.raw}>
            <td data-label="Value in your file">
              <strong>{row.raw}</strong>
              <input type="hidden" name={`${prefix}Raw`} value={row.raw} />
            </td>
            <td data-label="Records">{row.count}</td>
            <td data-label={label}>
              <select name={`${prefix}To`} defaultValue={row.resolved} aria-label={`${label} for ${row.raw}`}>
                <option value="">{empty}</option>
                {choices.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.label}
                  </option>
                ))}
              </select>
            </td>
            <td data-label="">
              <span className={row.needs ? "pill warn" : "pill ok"}>{row.needs ? "Needs a match" : "Matched"}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
