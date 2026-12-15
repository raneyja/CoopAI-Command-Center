import Link from "next/link";
import { acceptFile } from "@/app/import-actions";
import { first, Notice } from "@/components/Notice";
import { longDate, meaningLabel, reviewImport, reviewLines } from "@/lib/import";
import { openProject } from "@/lib/project-page";

export default async function ReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const opened = await openProject(id);
  if (!opened) return null;
  const { project, role } = opened;
  const draft = project.draft;
  if (role === "viewer" || !draft) {
    return (
      <>
        <h1>Review import</h1>
        <p>{role === "viewer" ? "An admin or a member imports a file." : "Upload a file first."}</p>
      </>
    );
  }
  const saved = project.datasets.find((item) => item.name.toLowerCase() === draft.datasetName.toLowerCase()) ?? null;
  const review = reviewImport(project, draft, saved);
  const lines = reviewLines(review);
  return (
    <>
      <h1>Review import</h1>
      <p className="step">
        {draft.datasetName}
        {draft.exportDate ? ` · exported ${longDate(draft.exportDate)}` : ""}
      </p>
      <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} />
      <section className="card">
        <div className="stats">
          <div className="stat">
            <b>{review.items}</b>
            <span>Items</span>
          </div>
          <div className="stat">
            <b>{review.open}</b>
            <span>Open</span>
          </div>
          <div className={`stat${review.locationMiss ? " warn" : ""}`}>
            <b>{review.locationMiss}</b>
            <span>Location not matched</span>
          </div>
        </div>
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
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <form action={acceptFile}>
          <input type="hidden" name="projectId" value={project.id} />
          <div className="form-actions">
            <Link className="ghost" href={`/projects/${project.id}/sources/import/values`}>
              Back
            </Link>
            <button className="primary" type="submit">
              Accept and make current
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
