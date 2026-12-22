"use client";

import { cancelFile } from "@/app/import-actions";

export function DeleteImport({ projectId }: { projectId: string }) {
  return (
    <form
      action={cancelFile}
      onSubmit={(event) => {
        if (!window.confirm("Delete this unfinished import?")) event.preventDefault();
      }}
    >
      <input type="hidden" name="projectId" value={projectId} />
      <button className="ghost" type="submit">
        Delete
      </button>
    </form>
  );
}
