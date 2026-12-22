"use client";

import { useState } from "react";

export function QualityPill({ pill, tone, note }: { pill: string; tone: "ok" | "warn"; note: string }) {
  const [open, setOpen] = useState(false);
  if (!note) return <span className={tone === "ok" ? "pill ok" : "pill warn"}>{pill}</span>;
  return (
    <span className="quality-pill">
      <button
        type="button"
        className={tone === "ok" ? "pill ok" : "pill warn"}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {pill}
      </button>
      <span className={open ? "quality-note open" : "quality-note"} role="note">
        {note}
      </span>
    </span>
  );
}
