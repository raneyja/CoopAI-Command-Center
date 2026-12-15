import Link from "next/link";
import { longDate } from "@/lib/import";
import { openProject } from "@/lib/project-page";
import { isoToday, sourceState, sourceStateLabel } from "@/lib/quality";

export default async function SourcesPage({ params }: { params: Promise<{ id: string }> }) {
  const opened = await openProject((await params).id);
  if (!opened) return null;
  const { project, role } = opened;
  const canImport = role === "admin" || role === "member";
  const today = isoToday();
  const rows = project.datasets
    .map((dataset) => {
      const current = dataset.versions.find((version) => version.current);
      return current
        ? {
            id: dataset.id,
            name: dataset.name,
            count: current.records.length,
            date: current.exportDate,
            state: sourceState(dataset, today),
          }
        : null;
    })
    .filter((row) => row !== null);

  return (
    <>
      <div className="members-top">
        <div>
          <h1>Sources</h1>
          <p className="sub">{project.name}</p>
        </div>
        {canImport ? (
          <Link className="primary" href={`/projects/${project.id}/sources/import`}>
            Import a file
          </Link>
        ) : null}
      </div>
      {project.draft && canImport ? (
        <p>
          An import of {project.draft.datasetName} is in progress.{" "}
          <Link href={`/projects/${project.id}/sources/import`}>Continue it</Link>
        </p>
      ) : null}
      <section className="card">
        {rows.length === 0 ? (
          <p>{canImport ? "No files accepted yet." : "No files accepted yet. An admin or a member imports a file."}</p>
        ) : (
          <table className="sheet">
            <thead>
              <tr>
                <th>Name</th>
                <th>Records</th>
                <th>As of</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="Name">
                    <Link href={`/projects/${project.id}/sources/${row.id}/history`}>{row.name}</Link>
                  </td>
                  <td data-label="Records">{row.count}</td>
                  <td data-label="As of">{longDate(row.date)}</td>
                  <td data-label="Status">
                    <span className={row.state === "current" ? "pill ok" : "pill warn"}>{sourceStateLabel(row.state)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
