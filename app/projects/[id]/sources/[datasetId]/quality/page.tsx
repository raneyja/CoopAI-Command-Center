import Link from "next/link";
import { notFound } from "next/navigation";
import { savePlaceMatches } from "@/app/import-actions";
import { AddMissingPlaces } from "@/components/AddMissingPlaces";
import { first, Notice } from "@/components/Notice";
import { QualityPill } from "@/components/QualityPill";
import { longDate, placeOptions } from "@/lib/import";
import { missingPlacesFor, placeGap } from "@/lib/missing-values";
import { openManagedProjectRows } from "@/lib/project-page";
import { qualityReport } from "@/lib/quality";
import { savedBy } from "@/lib/store";

export default async function QualityPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; datasetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id, datasetId } = await params;
  const query = await searchParams;
  const opened = await openManagedProjectRows(id, datasetId);
  if (!opened) return null;
  const { project, role, viewer } = opened;
  const ownBoards = project.dashboards.filter((dashboard) => savedBy(dashboard, viewer));
  const dataset = project.datasets.find((item) => item.id === datasetId);
  const current = dataset?.versions.find((version) => version.current);
  if (!dataset || !current) notFound();
  const report = qualityReport(current.records);
  const canImport = role === "admin" || role === "member";
  const unmatched = [...new Set(current.records.filter((record) => record.locationRaw && !record.placeId).map((record) => record.locationRaw))];
  const options = placeOptions(project);
  const placed = first(query.placed) === "1";

  return (
    <>
      <h1>Data quality · {dataset.name}</h1>
      <p className="sub">How complete the current import is, and what that means for answers.</p>
      <Notice
        n={first(query.n)}
        name={first(query.name)}
        child={first(query.child)}
        parent={first(query.parent)}
        structure={first(query.structure)}
        added={first(query.added)}
        skipped={first(query.skipped)}
        what={first(query.what)}
      />
      {canImport && unmatched.length > 0 ? (
        <AddMissingPlaces
          projectId={project.id}
          datasetId={dataset.id}
          values={missingPlacesFor(unmatched, project)}
          ranks={project.ranks}
          places={project.locations}
          admin={role === "admin"}
          fileName={current.fileName}
        />
      ) : null}
      <section className="card">
        <div className="members-top">
          <h2>Completeness</h2>
          <p className="hint">As of {longDate(current.exportDate)}</p>
        </div>
        <table className="sheet">
          <thead>
            <tr>
              <th>Part</th>
              <th>Filled in</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => (
              <tr key={row.label}>
                <td data-label="Part">{row.label}</td>
                <td data-label="Filled in">
                  <span className="bar" aria-hidden="true">
                    <span style={{ width: `${row.percent}%` }} />
                  </span>
                  {row.percent}%
                </td>
                <td data-label="">
                  <QualityPill pill={row.pill} tone={row.tone} note={row.note} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card">
        <h2>What this affects</h2>
        {report.effects.length === 0 ? <p>Nothing is missing from this import.</p> : null}
        {report.effects.length > 0 ? (
          <ul>
            {report.effects.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
        {placed && ownBoards.every((dashboard) => dashboard.charts.length === 0) ? (
          <p>The current import uses this match. No charts use it yet.</p>
        ) : null}
        {placed && ownBoards.some((dashboard) => dashboard.charts.length > 0) ? (
          <p>
            The current import uses this match. This updates{" "}
            {ownBoards
              .filter((dashboard) => dashboard.charts.length > 0)
              .map((dashboard) => dashboard.name)
              .join(", ")}
            .
          </p>
        ) : null}
        {canImport && unmatched.length > 0 ? (
          <form action={savePlaceMatches}>
            <input type="hidden" name="projectId" value={project.id} />
            <input type="hidden" name="datasetId" value={dataset.id} />
            <table className="sheet">
              <thead>
                <tr>
                  <th>Location in the file</th>
                  <th>Project location</th>
                </tr>
              </thead>
              <tbody>
                {unmatched.map((raw) => (
                  <tr key={raw}>
                    <td data-label="Location in the file">
                      {raw}
                      {placeGap(raw, project) ? <p className="hint">{placeGap(raw, project)}</p> : null}
                      <input type="hidden" name="placeRaw" value={raw} />
                    </td>
                    <td data-label="Project location">
                      <select name="placeTo" defaultValue="" aria-label={`Place for ${raw}`}>
                        <option value="">Leave unmatched</option>
                        {options.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="form-actions">
              <button className="primary" type="submit">
                Match locations
              </button>
            </div>
          </form>
        ) : null}
        <div className="form-actions">
          <Link className="ghost" href={`/projects/${project.id}/sources/${dataset.id}/history`}>
            Import history
          </Link>
        </div>
      </section>
    </>
  );
}
