"use client";

import { useEffect, useState } from "react";
import { ancestorIds, chooseRank, chosenPlaceId, fillPlace, finishedPlaceId, placesUnder } from "@/lib/locations";
import type { LocationNode, Rank } from "@/lib/types";

export function PlaceMenus({
  raw,
  ranks,
  places,
  resolved,
  onSave,
}: {
  raw: string;
  ranks: Rank[];
  places: LocationNode[];
  resolved: string;
  onSave?: (placeId: string) => void;
}) {
  const filled = resolved ? ancestorIds(places, resolved) : fillPlace(raw, places).ids;
  const [chosen, setChosen] = useState<string[]>(() => filled);
  const [picked, setPicked] = useState(Boolean(resolved));
  const placeKey = places.map((place) => place.id).join(",");
  useEffect(() => {
    const next = resolved ? ancestorIds(places, resolved) : fillPlace(raw, places).ids;
    setChosen(next);
    setPicked(Boolean(resolved));
  }, [resolved, raw, placeKey]);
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
      <input type="hidden" name="placeTo" value={picked ? finishedPlaceId(raw, chosenPlaceId(chosen), places, ranks) : ""} />
      {menus.map((menu, index) => (
        <select
          key={menu.rank}
          value={menu.value}
          aria-label={`${menu.rank} for ${raw}`}
          onChange={(event) => {
            const next = chooseRank(chosen, index, event.target.value);
            setPicked(true);
            setChosen(next);
            if (index === 0 && event.target.value === "") onSave?.("");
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
