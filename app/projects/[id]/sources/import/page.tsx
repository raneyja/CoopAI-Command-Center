import Link from "next/link";
import { cancelFile, continueImport, uploadFile } from "@/app/import-actions";
import { ImportSaveButton, ImportSaveForm } from "@/components/ImportSave";
import { first, Notice } from "@/components/Notice";
import { noticeText } from "@/lib/notices";
import { RememberStep } from "@/components/RememberStep";
import { columnCounts, columnGate, longDate, unresolvedValues } from "@/lib/import";
import { needsFirstSchedule } from "@/lib/place-setup";
import { openManagedProject } from "@/lib/project-page";
import { IMPORT_PRESETS, presetById } from "@/lib/presets";

export default async function UploadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const opened = await openManagedProject(id);
  if (!opened) return null;
  const { project, role } = opened;
  const canImport = role === "admin" || role === "member";
  const draft = project.draft;
  const saved = draft
    ? project.datasets.find((item) => item.name.toLowerCase() === draft.datasetName.toLowerCase()) ?? null
    : null;
  const counts = draft ? columnCounts(draft.columns) : null;
  const ready = draft ? columnGate(draft.columns, draft.preset || "").ok && unresolvedValues(draft, project, saved) === 0 : false;
  const kind = typeof query.kind === "string" ? query.kind : "";
  const preset = presetById(draft?.preset || kind);
  const offered = preset && (preset.id !== "cxalloy-issues" || draft?.preset === "cxalloy-issues") ? preset : null;
  const chosen = Boolean(draft) || Boolean(offered) || kind === "other";
  const fail = noticeText({ n: first(query.n), name: first(query.name) });
  const uploadFail = !draft && fail && first(query.n) !== "added" ? fail : "";
  const steps = offered
    ? offered.steps
    : [
        "Export a CSV or Excel file from the tool.",
        "Include every column. This import keeps the ones you do not use.",
        "Upload it here. The next file with the same name uses this match.",
      ];

  return (
    <>
      {draft && canImport ? <RememberStep projectId={project.id} step="upload" /> : null}
      <h1>{draft ? `Import ${draft.datasetName}` : offered ? offered.label : kind === "other" ? "Other file" : "Import a file"}</h1>
      <p className="step">Step 1 of 3 · Upload</p>
      {uploadFail && chosen ? null : <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} />}
      {needsFirstSchedule(project) && !draft ? <p>Upload the schedule first.</p> : null}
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
            ) : !chosen ? (
              <div className="preset-grid">
                {IMPORT_PRESETS.map((item) => (
                  <Link key={item.id} className="card preset" href={`/projects/${project.id}/sources/import?kind=${item.id}`}>
                    <strong>{item.label}</strong>
                    <span>{item.blurb}</span>
                  </Link>
                ))}
                <Link className="card preset" href={`/projects/${project.id}/sources/import?kind=other`}>
                  <strong>Other file</strong>
                  <span>CSV or Excel. You match the columns yourself.</span>
                </Link>
              </div>
            ) : (
              <ImportSaveForm kind="upload" action={uploadFile} fileName="" error={uploadFail}>
                <input type="hidden" name="projectId" value={project.id} />
                <input type="hidden" name="preset" value={offered?.id ?? ""} />
                <label className="entry">
                  <span>Name</span>
                  <input name="datasetName" required maxLength={80} defaultValue={offered?.label ?? ""} />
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
                  <input name="file" type="file" required accept={offered?.id === "p6-schedule" ? ".xer,.xml,application/xml,text/xml" : ".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"} />
                </label>
                <div className="form-actions">
                  <Link className="ghost" href={`/projects/${project.id}/sources`}>
                    Cancel
                  </Link>
                  <ImportSaveButton>Upload</ImportSaveButton>
                </div>
              </ImportSaveForm>
            )}
          </section>
          <section className="card">
            <h2>How to export</h2>
            <ol>
              {steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </>
  );
}
