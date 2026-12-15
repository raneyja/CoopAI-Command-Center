import Link from "next/link";
import { cancelFile, continueImport, uploadFile } from "@/app/import-actions";
import { first, Notice } from "@/components/Notice";
import { columnCounts, columnGate, longDate, unresolvedValues } from "@/lib/import";
import { openProject } from "@/lib/project-page";

export default async function UploadPage({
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
  const canImport = role === "admin" || role === "member";
  const draft = project.draft;
  const saved = draft
    ? project.datasets.find((item) => item.name.toLowerCase() === draft.datasetName.toLowerCase()) ?? null
    : null;
  const counts = draft ? columnCounts(draft.columns) : null;
  const ready = draft ? columnGate(draft.columns).ok && unresolvedValues(draft, project, saved) === 0 : false;

  return (
    <>
      <h1>{draft ? `Import ${draft.datasetName}` : "Import a file"}</h1>
      <p className="step">Step 1 of 3 · Upload</p>
      <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} />
      {!canImport ? (
        <section className="card">
          <p>An admin or a member imports a file.</p>
        </section>
      ) : (
        <div className="import-grid">
          <section className="card">
            {draft ? (
              <>
                <div className="file-box">
                  <strong>{draft.fileName}</strong>
                  <span className="hint">
                    {draft.rows.length} rows · {draft.headers.length} columns
                    {draft.sheetName && draft.sheetName !== "CSV" ? ` · ${draft.sheetName}` : ""}
                  </span>
                </div>
                <form action={continueImport}>
                  <input type="hidden" name="projectId" value={project.id} />
                  <label className="entry">
                    <span>Exported on</span>
                    <input name="exportDate" type="date" required defaultValue={draft.exportDate} />
                  </label>
                  <label className="entry">
                    <span>Date format in this file</span>
                    <select name="dateOrder" defaultValue={draft.dateOrder}>
                      <option value="mdy">Month/Day/Year</option>
                      <option value="dmy">Day/Month/Year</option>
                    </select>
                  </label>
                  <p className="hint">
                    {saved
                      ? counts?.needs
                        ? `Saved match for ${saved.name}. ${counts.needs} ${counts.needs === 1 ? "column needs" : "columns need"} a choice.`
                        : `Saved match for ${saved.name}.`
                      : counts?.needs
                        ? `${counts.needs} ${counts.needs === 1 ? "column needs" : "columns need"} a choice.`
                        : "Columns are matched. Confirm them on the next step if you want to change one."}
                    {draft.exportDate ? ` Export date read as ${longDate(draft.exportDate)}.` : ""}
                  </p>
                  <div className="form-actions">
                    <button className="primary" type="submit">
                      {ready ? "Continue to review" : "Continue"}
                    </button>
                  </div>
                </form>
                <form action={cancelFile}>
                  <input type="hidden" name="projectId" value={project.id} />
                  <button className="ghost" type="submit">
                    Cancel
                  </button>
                </form>
              </>
            ) : (
              <form action={uploadFile}>
                <input type="hidden" name="projectId" value={project.id} />
                <label className="entry">
                  <span>Name</span>
                  <input name="datasetName" required maxLength={80} />
                </label>
                <label className="entry">
                  <span>Date format in this file</span>
                  <select name="dateOrder" defaultValue="mdy">
                    <option value="mdy">Month/Day/Year</option>
                    <option value="dmy">Day/Month/Year</option>
                  </select>
                </label>
                <label className="entry">
                  <span>File</span>
                  <input name="file" type="file" required accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
                </label>
                <div className="form-actions">
                  <Link className="ghost" href={`/projects/${project.id}/sources`}>
                    Cancel
                  </Link>
                  <button className="primary" type="submit">
                    Upload
                  </button>
                </div>
              </form>
            )}
          </section>
          <section className="card">
            <h2>How to export</h2>
            <ol>
              <li>Export a CSV or Excel file from the tool.</li>
              <li>Include every column. This import keeps the ones you do not use.</li>
              <li>Upload it here. The next file with the same name uses this match.</li>
            </ol>
          </section>
        </div>
      )}
    </>
  );
}
