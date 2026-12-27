"use client";

import { useState } from "react";
import { addMissingPlaces } from "@/app/import-actions";
import type { MissingPlace } from "@/lib/doxel-places";

export function AddMissingPlaces({ projectId, places }: { projectId: string; places: MissingPlace[] }) {
  const [open, setOpen] = useState(false);
  if (places.length === 0) return null;
  return (
    <section className="card value-block">
      <h2>Add missing places</h2>
      {open ? (
        <>
          <ul className="missing-places">
            {places.map((place) => (
              <li key={`${place.floorId}-${place.room}`}>
                {place.room} under {place.floor}
              </li>
            ))}
          </ul>
          <form action={addMissingPlaces}>
            <input type="hidden" name="projectId" value={projectId} />
            <div className="form-actions">
              <button className="ghost" type="button" onClick={() => setOpen(false)}>
                Back
              </button>
              <button className="primary" type="submit">
                Add these places
              </button>
            </div>
          </form>
        </>
      ) : (
        <div className="form-actions">
          <button className="primary" type="button" onClick={() => setOpen(true)}>
            Add missing places
          </button>
        </div>
      )}
    </section>
  );
}
