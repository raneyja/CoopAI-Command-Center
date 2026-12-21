"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

const EditContext = createContext<{
  editing: string | null;
  setEditing: (id: string | null) => void;
} | null>(null);

export function EditScope({ children }: { children: ReactNode }) {
  const [editing, setEditing] = useState<string | null>(null);
  return <EditContext.Provider value={{ editing, setEditing }}>{children}</EditContext.Provider>;
}

export function NameEdit({
  id,
  name,
  action,
  fields,
  canEdit,
  label,
}: {
  id: string;
  name: string;
  action: (formData: FormData) => void | Promise<void>;
  fields: Record<string, string>;
  canEdit: boolean;
  label?: string;
}) {
  const scope = useContext(EditContext);
  const editing = scope?.editing === id;

  if (!canEdit || !scope) {
    return (
      <div className="name-row">
        <div className="place-name">
          <strong>{name}</strong>
          {label ? <span className="rank">{label}</span> : null}
        </div>
      </div>
    );
  }

  if (!editing) {
    return (
      <div className="name-row">
        <div className="place-name">
          <strong>{name}</strong>
          {label ? <span className="rank">{label}</span> : null}
        </div>
        <button type="button" className="edit-quiet" onClick={() => scope.setEditing(id)}>
          Edit
        </button>
      </div>
    );
  }

  return (
    <form
      action={action}
      className="name-edit"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          scope.setEditing(null);
        }
      }}
    >
      {Object.entries(fields).map(([field, value]) => (
        <input key={field} type="hidden" name={field} value={value} />
      ))}
      <input name="name" defaultValue={name} maxLength={80} autoFocus aria-label={`Name for ${name}`} />
      <button className="ghost">Save</button>
      <button type="button" className="ghost" onClick={() => scope.setEditing(null)}>
        Cancel
      </button>
    </form>
  );
}
