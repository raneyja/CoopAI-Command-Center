"use client";

import { useEffect, useRef, useState } from "react";
import { addOperator } from "@/app/operator-actions";

export function AddOperatorForm({ startOpen = false }: { startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!open) return;
    formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [open]);

  if (!open) {
    return (
      <button className="primary" type="button" onClick={() => setOpen(true)}>
        Add an operator
      </button>
    );
  }

  return (
    <form ref={formRef} className="card operator-form" action={addOperator}>
      <h2>Add an operator</h2>
      <label className="entry">
        <span>Name</span>
        <input name="name" required maxLength={80} autoComplete="off" />
      </label>
      <label className="entry">
        <span>Email</span>
        <input name="email" type="email" required maxLength={120} autoComplete="off" />
      </label>
      <div className="form-actions">
        <button className="ghost" type="button" onClick={() => setOpen(false)}>
          Close
        </button>
        <button className="primary" type="submit">
          Add operator
        </button>
      </div>
    </form>
  );
}
