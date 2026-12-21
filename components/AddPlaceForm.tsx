"use client";

import { useState } from "react";
import { addPlace } from "@/app/actions";
import { placePath } from "@/lib/locations";
import type { Rank } from "@/lib/types";

type Place = { id: string; name: string; rank: Rank; parentId: string | null };

export function AddPlaceForm({
  projectId,
  ranks,
  places,
}: {
  projectId: string;
  ranks: Rank[];
  places: Place[];
}) {
  const [rank, setRank] = useState<Rank>(ranks[0]);
  const above = ranks[ranks.indexOf(rank) - 1] as Rank | undefined;
  const parents = above
    ? places
        .filter((place) => place.rank === above)
        .map((place) => ({ id: place.id, label: placePath(places, place.id) }))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }))
    : [];
  const blocked = Boolean(above) && parents.length === 0;

  return (
    <form action={addPlace} className="add-place">
      <input type="hidden" name="projectId" value={projectId} />
      <label className="entry wide">
        <span>Name</span>
        <textarea name="name" required rows={3} autoComplete="off" />
      </label>
      <label className="entry">
        <span>Kind</span>
        <select name="rank" value={rank} onChange={(event) => setRank(event.target.value as Rank)}>
          {ranks.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>
      {above ? (
        <label className="entry">
          <span>Inside</span>
          <select name="parentId" disabled={blocked}>
            {parents.map((place) => (
              <option key={place.id} value={place.id}>
                {place.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="parentId" value="" />
      )}
      {blocked ? <p className="hint">Add a {above?.toLowerCase()} first.</p> : <p className="hint">A comma or a new line separates names.</p>}
      <div className="form-actions">
        <button className="primary" disabled={blocked}>
          Add place
        </button>
      </div>
    </form>
  );
}
