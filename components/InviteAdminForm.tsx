"use client";

import { useEffect, useRef, useState } from "react";
import { inviteCustomerAdmin } from "@/app/operator-actions";

export function InviteAdminForm({ customerId, startOpen = false }: { customerId: string; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!open) return;
    formRef.current?.querySelector<HTMLInputElement>("input:not([type='hidden'])")?.focus();
  }, [open]);

  if (!open) {
    return (
      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h2>Invite an admin</h2>
          <button className="ghost" type="button" onClick={() => setOpen(true)}>
            Invite
          </button>
        </div>
      </section>
    );
  }

  return (
    <form ref={formRef} className="card" action={inviteCustomerAdmin} style={{ marginTop: 16 }}>
      <h2>Invite an admin</h2>
      <input type="hidden" name="customerId" value={customerId} />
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
          Save invite
        </button>
      </div>
    </form>
  );
}
