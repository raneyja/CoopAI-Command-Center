"use client";

import { useEffect, useState } from "react";

type Line = { id: string; who: string; what: string; when: string; at?: string; targetEmail?: string };

export function CustomerLogCard({ lines, startOpen = false }: { lines: Line[]; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);

  if (!open) {
    return (
      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h2>Log</h2>
          <button className="ghost" type="button" onClick={() => setOpen(true)}>
            Open
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <div className="card-head">
        <h2>Log</h2>
        <button className="ghost" type="button" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      <LogTable lines={lines} />
    </section>
  );
}

export function LogTable({ lines }: { lines: Line[] }) {
  if (lines.length === 0) return <p className="hint">No lines yet.</p>;
  return (
    <table className="sheet">
      <thead>
        <tr>
          <th>Who</th>
          <th>What</th>
          <th>Email</th>
          <th>When</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.id}>
            <td>{line.who}</td>
            <td>{line.what}</td>
            <td>{line.targetEmail || ""}</td>
            <td>
              <LogWhen at={line.at} fallback={line.when} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function LogWhen({ at, fallback }: { at?: string; fallback: string }) {
  const [when, setWhen] = useState(fallback);
  useEffect(() => {
    if (!at) return;
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return;
    setWhen(
      date.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }),
    );
  }, [at]);
  return <time dateTime={at}>{when}</time>;
}
