"use client";

import { useState } from "react";

type Line = { id: string; who: string; what: string; when: string };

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
          <th>When</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.id}>
            <td>{line.who}</td>
            <td>{line.what}</td>
            <td>{line.when}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
