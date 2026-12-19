"use client";

import { useState } from "react";
import { ancestorIds, chooseRank, chosenPlaceId, placesUnder } from "@/lib/locations";
import type { LocationNode, Rank } from "@/lib/types";

export function PlaceMenus({
  raw,
  ranks,
  places,
  resolved,
}: {
  raw: string;
  ranks: Rank[];
  places: LocationNode[];
  resolved: string;
}) {
  const [chosen, setChosen] = useState<string[]>(() => (resolved ? ancestorIds(places, resolved) : []));
  const menus: { rank: Rank; options: LocationNode[]; value: string }[] = [];
  for (let index = 0; index < ranks.length; index += 1) {
    const parentId = index === 0 ? null : chosen[index - 1] || null;
    if (index > 0 && !parentId) break;
    const options = placesUnder(places, ranks[index], parentId);
    if (index > 0 && options.length === 0) break;
    menus.push({ rank: ranks[index], options, value: chosen[index] ?? "" });
  }

  return (
    <div className="place-menus">
      <input type="hidden" name="placeTo" value={chosenPlaceId(chosen)} />
      {menus.map((menu, index) => (
        <select
          key={menu.rank}
          value={menu.value}
          aria-label={`${menu.rank} for ${raw}`}
          onChange={(event) => {
            const value = event.target.value;
            setChosen((current) => chooseRank(current, index, value));
          }}
        >
          <option value="">{index === 0 ? "Leave unmatched" : ""}</option>
          {menu.options.map((place) => (
            <option key={place.id} value={place.id}>
              {place.name}
            </option>
          ))}
        </select>
      ))}
    </div>
  );
}
