import Link from "next/link";
import { saveColumnMap } from "@/app/import-actions";
import { ImportSaveButton, ImportSaveForm } from "@/components/ImportSave";
import { first, Notice } from "@/components/Notice";
import { noticeText } from "@/lib/notices";
import { RememberStep } from "@/components/RememberStep";
import { columnCounts, useLabel } from "@/lib/import";
import { openManagedProject } from "@/lib/project-page";
import { presetUse } from "@/lib/presets";
import { COLUMN_USES } from "@/lib/types";

export default async function ColumnsPage({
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
  const draft = project.draft;
  if (role === "viewer" || !draft) {
    return (
      <>
        <h1>Match columns</h1>
        <Notice n={first(query.n)} name={first(query.name)} />
        <p>{role === "viewer" ? "An admin or a member imports a file." : "Upload a file first."}</p>
        <Link href={`/projects/${project.id}/sources`}>Back to sources</Link>
      </>
    );
  }
  const counts = columnCounts(draft.columns);
  const leftOut = draft.columns.filter((column) => presetUse(column.header, draft.preset || "") === "skip").length;
  const leftOutLine =
    leftOut === 1 ? "1 column from the file is not used." : `${leftOut} columns from the file are not used.`;
  const fail = noticeText({ n: first(query.n), name: first(query.name) });
  const saveFail = fail && first(query.n) !== "added" ? fail : "";
  return (
    <>
      <RememberStep projectId={project.id} step="columns" />
      <h1>Match columns</h1>
      <p className="step">
        Step 2 of 3 · {draft.datasetName} · {draft.headers.length} columns in your file
      </p>
      {saveFail ? null : <Notice n={first(query.n)} name={first(query.name)} child={first(query.child)} parent={first(query.parent)} structure={first(query.structure)} />}
      <section className="card">
        <p className="hint">
          {counts.matched} matched
          {counts.needs ? ` · ${counts.needs} ${counts.needs === 1 ? "needs" : "need"} a choice` : ""}
        </p>
        {leftOut ? <p className="hint">{leftOutLine}</p> : null}
        <ImportSaveForm kind="columns" action={saveColumnMap} fileName={draft.fileName} error={saveFail}>
          <input type="hidden" name="projectId" value={project.id} />
          <table className="sheet">
            <thead>
              <tr>
                <th>Column in your file</th>
                <th>Use it as</th>
                <th>Example</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {draft.columns.map((column, index) => {
                if (presetUse(column.header, draft.preset || "") === "skip") return null;
                const example = draft.rows.map((row) => (row[index] ?? "").trim()).find(Boolean) || "—";
                const pill = column.use === "" ? "warn" : column.use === "skip" ? "muted" : "ok";
                const pillText = column.use === "" ? "Needs a choice" : column.use === "skip" ? "Not used" : "Matched";
                return (
                  <tr key={`${column.header}-${index}`}>
                    <td data-label="Column in your file">{column.header}</td>
                    <td data-label="Use it as">
                      <select name={`use-${index}`} defaultValue={column.use} aria-label={`Use ${column.header} as`}>
                        <option value="">Choose</option>
                        {COLUMN_USES.map((use) => (
                          <option key={use} value={use}>
                            {useLabel(use)}
                          </option>
                        ))}
                        <option value="skip">Not used</option>
                      </select>
                    </td>
                    <td data-label="Example">{example}</td>
                    <td data-label="">
                      <span className={`pill ${pill}`}>{pillText}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="form-actions">
            <Link className="ghost" href={`/projects/${project.id}/sources/import`}>
              Back
            </Link>
            <ImportSaveButton>Continue</ImportSaveButton>
          </div>
        </ImportSaveForm>
      </section>
    </>
  );
}
