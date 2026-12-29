"use client";

import { useEffect, useRef, useState } from "react";
import { createCustomer } from "@/app/operator-actions";

export function NewCustomerForm({ startOpen = false }: { startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!open) return;
    formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [open]);

  if (!open) {
    return (
      <button className="primary" type="button" onClick={() => setOpen(true)}>
        New customer
      </button>
    );
  }

  return (
    <form ref={formRef} className="card operator-form" action={createCustomer}>
      <h2>New customer</h2>
      <label className="entry">
        <span>Company name</span>
        <input name="name" required maxLength={80} autoComplete="off" />
      </label>
      <div className="form-actions">
        <button className="ghost" type="button" onClick={() => setOpen(false)}>
          Close
        </button>
        <button className="primary" type="submit">
          Create customer
        </button>
      </div>
    </form>
  );
}
