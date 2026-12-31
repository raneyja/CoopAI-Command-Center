import Link from "next/link";
import { longDate, meaningLabel, placeOptions } from "@/lib/import";
import { openProjectRows } from "@/lib/project-page";

export default async function EvidencePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const datasetId = typeof query.dataset === "string" ? query.dataset : "";
  const opened = await openProjectRows(id, datasetId);
  if (!opened) return null;
  const { project } = opened;
  const key = typeof query.key === "string" ? query.key : "";
  const dataset = project.datasets.find((item) => item.id === datasetId);
  const version = dataset?.versions.find((item) => item.current);
  const record = version?.records.find((item) => item.key === key);
  if (!dataset || !version || !record) {
    return (
      <>
        <h1>Record</h1>
        <p>That record isn't in the current file.</p>
      </>
    );
  }
  const place = record.placeId ? placeOptions(project).find((item) => item.id === record.placeId)?.label ?? "" : "";
  const overdue = record.meaning === "open" && record.due && record.due < version.exportDate;
  const original = record.originals[0] ?? {};
  return (
    <>
      <h1>
        {dataset.name} {record.key}
      </h1>
      <p className="sub">
        {record.title || "No title"} · as of {longDate(version.exportDate)}
      </p>
      <section className="card">
        <p>
          {meaningLabel(record.meaning)}
          {record.statusRaw ? ` · ${record.statusRaw} in the file` : ""}
          {place ? ` · ${place}` : record.locationRaw ? ` · ${record.locationRaw} is not matched` : ""}
        </p>
        {overdue ? <p>Past its due date, measured from the export date.</p> : null}
        {record.ball ? <p>{record.ball} has it next.</p> : null}
        <table className="sheet">
          <tbody>
            {Object.entries(original).map(([header, value]) => (
              <tr key={header}>
                <td data-label="Column">{header}</td>
                <td data-label="Value">{value || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          <Link href={`/projects/${project.id}/assistant`}>Back to the assistant</Link>
        </p>
      </section>
    </>
  );
}
