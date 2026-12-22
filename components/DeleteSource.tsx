"use client";

import { deleteSource } from "@/app/import-actions";

export function DeleteSource({ projectId, datasetId }: { projectId: string; datasetId: string }) {
  return (
    <form
      className="source-delete"
      action={deleteSource}
      onSubmit={(event) => {
        if (!window.confirm("Delete this source and its import history?")) event.preventDefault();
      }}
    >
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="datasetId" value={datasetId} />
      <button className="ghost" type="submit">
        Delete
      </button>
    </form>
  );
}
