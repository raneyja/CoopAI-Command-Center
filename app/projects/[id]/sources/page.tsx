import Link from "next/link";
import { DeleteImport } from "@/components/DeleteImport";
import { SourceGroups } from "@/components/SourceGroups";
import { importResumePath, longDate } from "@/lib/import";
import { openManagedProject } from "@/lib/project-page";
import { isoToday, sourceState } from "@/lib/quality";
import { groupSources } from "@/lib/sources";

export default async function SourcesPage({ params }: { params: Promise<{ id: string }> }) {
  const opened = await openManagedProject((await params).id);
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
            count: current.records.length > 0 ? current.records.length : (current.recordCount ?? 0),
            acceptedAt: current.acceptedAt,
            state: sourceState(dataset, today),
          }
        : null;
    })
    .filter((row) => row !== null);
  const groups = groupSources(project.datasets, rows);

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
        <section className="card import-progress">
          <div>
            <strong>{project.draft.datasetName}</strong>
            <p className="hint">{project.draft.exportDate ? longDate(project.draft.exportDate) : "No export date"}</p>
            <p>In progress</p>
          </div>
          <div className="form-actions">
            <DeleteImport projectId={project.id} />
            <Link className="primary" href={importResumePath(project.id, project.draft.leftAt)}>
              Continue
            </Link>
          </div>
        </section>
      ) : null}
      {rows.length === 0 ? (
        <section className="card">
          <p>{canImport ? "No files accepted yet." : "No files accepted yet. An admin or a member imports a file."}</p>
        </section>
      ) : (
        <SourceGroups projectId={project.id} timeZone={project.timeZone} canImport={canImport} groups={groups} />
      )}
    </>
  );
}
