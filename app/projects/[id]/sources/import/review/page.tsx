import Link from "next/link";
import { acceptFile } from "@/app/import-actions";
import { ImportSaveButton, ImportSaveForm } from "@/components/ImportSave";
import { first, Notice } from "@/components/Notice";
import { noticeText } from "@/lib/notices";
import { RememberStep } from "@/components/RememberStep";
import { longDate, meaningLabel, reviewImport, reviewLines, scheduleReview } from "@/lib/import";
import { openManagedProjectRows } from "@/lib/project-page";
import { distinctTrades } from "@/lib/presets";
import { reviewSuggestions } from "@/lib/name-review";
import { NameSuggestions } from "@/components/NameSuggestions";
import { needsConfirmPlaces } from "@/lib/place-setup";

export default async function ReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const opened = await openManagedProjectRows(id);
  if (!opened) return null;
  const { project, role } = opened;
  const draft = project.draft;
  if (role === "viewer" || !draft) {
    return (
      <>
        <h1>Review import</h1>
        <Notice n={first(query.n)} name={first(query.name)} />
        <p>{role === "viewer" ? "An admin or a member imports a file." : "Upload a file first."}</p>
      </>
    );
  }
  if (needsConfirmPlaces(project)) {
    return (
      <>
        <h1>Review import</h1>
        <p>Confirm the places before this schedule is accepted.</p>
        <Link href={`/projects/${project.id}/sources/import/places`}>Confirm places</Link>
      </>
    );
  }
  const suggestions = await reviewSuggestions(opened.viewer.stage, opened.viewer, project);
  const saved = project.datasets.find((item) => item.name.toLowerCase() === draft.datasetName.toLowerCase()) ?? null;
  const review = reviewImport(project, draft, saved);
  const tradeIndex = draft.columns.findIndex((column) => column.use === "trade");
  const oneTrade = tradeIndex >= 0 && distinctTrades(draft.rows.map((row) => row[tradeIndex] ?? "")).length === 1;
  const lines = reviewLines(review);
  const schedule = draft.preset === "p6-schedule" ? scheduleReview(review.records) : null;
  const fail = noticeText({ n: first(query.n), name: first(query.name) });
  const saveFail = fail && first(query.n) !== "added" ? fail : "";
  return (
    <>
      <RememberStep projectId={project.id} step="review" />
      <h1>Review import</h1>
      <p className="step">
        {draft.datasetName}
        {draft.exportDate ? ` · exported ${longDate(draft.exportDate)}` : ""}
      </p>
      {saveFail ? null : <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} />}
      <section className="card">
        <div className="stats">
          <div className="stat">
            <b>{review.items}</b>
            <span>{draft.preset === "p6-schedule" ? "Activities" : draft.preset === "doxel-progress" ? "Rows" : "Items"}</span>
          </div>
          {schedule ? (
            <>
              <div className="stat">
                <b>{schedule.dataDate ? longDate(schedule.dataDate) : "—"}</b>
                <span>Data date</span>
              </div>
              <div className="stat">
                <b>{schedule.scheduledFinish ? longDate(schedule.scheduledFinish) : "—"}</b>
                <span>Scheduled finish</span>
              </div>
              <div className="stat">
                <b>{schedule.critical}</b>
                <span>Critical activities</span>
              </div>
            </>
          ) : draft.preset === "doxel-progress" ? (
            <div className="stat">
              <b>{longDate(draft.exportDate)}</b>
              <span>Latest capture</span>
            </div>
          ) : (
            <div className="stat">
              <b>{review.open}</b>
              <span>Open</span>
            </div>
          )}
          <div className={`stat${review.locationMiss ? " warn" : ""}`}>
            <b>{review.locationMiss}</b>
            <span>Location not matched</span>
          </div>
        </div>
        {draft.preset === "doxel-progress" || draft.preset === "p6-schedule" ? null : (
          <table className="sheet">
            <thead>
              <tr>
                <th>Status in the file</th>
                <th>Counts as</th>
                <th>Items</th>
              </tr>
            </thead>
            <tbody>
              {review.statuses.map((row) => (
                <tr key={`${row.raw}-${row.meaning}`}>
                  <td data-label="Status in the file">{row.raw}</td>
                  <td data-label="Counts as">{meaningLabel(row.meaning)}</td>
                  <td data-label="Items">{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </section>
      <NameSuggestions projectId={project.id} suggestions={suggestions} canDecide={role === "admin"} back={`/projects/${project.id}/sources/import/review`} />
      <section className="card">
        <ImportSaveForm kind="accept" action={acceptFile} fileName={draft.fileName} error={saveFail}>
          <input type="hidden" name="projectId" value={project.id} />
          {draft.preset === "acc-issues" ? (
            <fieldset className="entry">
              <legend>Is this the full issue list?</legend>
              <label>
                <input type="radio" name="scope" value="full" required /> Full list
              </label>
              <label>
                <input type="radio" name="scope" value="capped" /> Capped or filtered
              </label>
            </fieldset>
          ) : null}
          {draft.preset && oneTrade ? (
            <label className="entry check">
              <input type="checkbox" name="oneTrade" value="yes" required />
              <span>This file is one trade.</span>
            </label>
          ) : null}
          <div className="form-actions">
            <Link className="ghost" href={`/projects/${project.id}/sources/import/values`}>
              Back
            </Link>
            <ImportSaveButton>Accept and make current</ImportSaveButton>
          </div>
        </ImportSaveForm>
      </section>
    </>
  );
}
