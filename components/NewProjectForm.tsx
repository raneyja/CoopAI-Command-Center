"use client";

import { useEffect, useRef, useState } from "react";
import { createProject } from "@/app/actions";

export function NewProjectForm({
  structures,
  donors,
}: {
  structures: { id: string; label: string }[];
  donors: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!open) return;
    formRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    formRef.current?.querySelector("input")?.focus();
  }, [open]);

  if (!open) {
    return (
      <button className="primary" type="button" onClick={() => setOpen(true)}>
        New project
      </button>
    );
  }

  return (
    <form ref={formRef} className="new-project" action={createProject}>
      <h2>New project</h2>
      <label className="entry">
        <span>Project name</span>
        <input name="name" required maxLength={80} autoComplete="off" />
      </label>
      <label className="entry">
        <span>Location structure</span>
        <select name="structure" defaultValue={structures[0]?.id}>
          {structures.map((structure) => (
            <option key={structure.id} value={structure.id}>
              {structure.label}
            </option>
          ))}
        </select>
      </label>
      <label className="entry">
        <span>Start from</span>
        <select name="copyFrom" defaultValue="">
          <option value="">Blank</option>
          {donors.map((project) => (
            <option key={project.id} value={project.id}>
              Copy trades and companies from {project.name}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">Add places once the project is created.</p>
      <div className="form-actions">
        <button className="ghost" type="button" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button className="primary">Create project</button>
      </div>
    </form>
  );
}
