"use client";

import { useState } from "react";
import { saveSubscription } from "@/app/operator-actions";
import type { SubscriptionStatus } from "@/lib/types";

export function SubscriptionCard({
  customerId,
  startDate,
  endDate,
  seats,
  status,
  line,
  startOpen = false,
}: {
  customerId: string;
  startDate: string;
  endDate: string;
  seats: number;
  status: SubscriptionStatus;
  line: string;
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);

  if (!open) {
    return (
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Subscription</h2>
            <p className="hint">{line}</p>
          </div>
          <button className="ghost" type="button" onClick={() => setOpen(true)}>
            Change
          </button>
        </div>
      </section>
    );
  }

  return (
    <form className="card" action={saveSubscription}>
      <h2>Subscription</h2>
      <input type="hidden" name="customerId" value={customerId} />
      <label className="entry">
        <span>Start date</span>
        <input type="date" name="startDate" defaultValue={startDate} />
      </label>
      <label className="entry">
        <span>End date</span>
        <input type="date" name="endDate" defaultValue={endDate} />
      </label>
      <label className="entry">
        <span>Seats</span>
        <input type="number" name="seats" min={0} step={1} defaultValue={seats} required />
      </label>
      <label className="entry">
        <span>Status</span>
        <select name="status" defaultValue={status}>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="ended">Ended</option>
        </select>
      </label>
      <div className="form-actions">
        <button className="ghost" type="button" onClick={() => setOpen(false)}>
          Close
        </button>
        <button className="primary" type="submit">
          Save subscription
        </button>
      </div>
    </form>
  );
}
