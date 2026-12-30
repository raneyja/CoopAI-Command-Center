import Link from "next/link";
import { notFound } from "next/navigation";
import { first, Notice } from "@/components/Notice";
import { longDate } from "@/lib/import";
import { openManagedProject } from "@/lib/project-page";
import { historyRows } from "@/lib/quality";

export default async function HistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; datasetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id, datasetId } = await params;
  const query = await searchParams;
  const opened = await openManagedProject(id);
  if (!opened) return null;
  const dataset = opened.project.datasets.find((item) => item.id === datasetId);
  if (!dataset) notFound();
  const rows = historyRows(dataset);
  const count = rows.length === 1 ? "1 import" : `${rows.length} imports`;
  return (
    <>
      <h1>{dataset.name} · import history</h1>
      <p className="sub">Answers use the newest accepted import. Older imports stay here.</p>
      <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} />
      <section className="card">
        <p className="hint">{count}</p>
        <table className="sheet">
          <thead>
            <tr>
              <th>Exported</th>
              <th>Imported by</th>
              <th>Items</th>
              <th>Open</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td data-label="Exported">
                  {row.exportDate ? longDate(row.exportDate) : "—"}
                  {row.note ? <div className="person-email">{row.note}</div> : null}
                </td>
                <td data-label="Imported by">{row.by}</td>
                <td data-label="Items">{row.items ?? "—"}</td>
                <td data-label="Open">{row.open ?? "—"}</td>
                <td data-label="Status">
                  {row.kind === "current" ? <span className="pill ok">Current</span> : null}
                  {row.kind === "history" ? <span className="pill muted">History</span> : null}
                  {row.kind === "rejected" ? <span className="pill warn">Rejected · {row.reason}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">To fix a file that was not accepted, upload a corrected export. It becomes current once accepted.</p>
        <div className="form-actions">
          <Link className="ghost" href={`/projects/${id}/sources/${dataset.id}/quality`}>
            Check data quality
          </Link>
          <Link className="ghost" href={`/projects/${id}/sources`}>
            Back to sources
          </Link>
        </div>
      </section>
    </>
  );
}
