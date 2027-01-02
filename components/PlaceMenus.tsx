"use client";

import { useEffect, useState } from "react";
import { ancestorIds, chooseRank, chosenForRanks, chosenPlaceId, fillPlace, finishedPlaceId, placeMenusFor } from "@/lib/locations";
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
  const filled = chosenForRanks(places, ranks, resolved ? ancestorIds(places, resolved) : fillPlace(raw, places).ids);
  const [chosen, setChosen] = useState<string[]>(() => filled);
  const [picked, setPicked] = useState(Boolean(resolved));
  const placeKey = places.map((place) => place.id).join(",");
  useEffect(() => {
    const next = chosenForRanks(places, ranks, resolved ? ancestorIds(places, resolved) : fillPlace(raw, places).ids);
    setChosen(next);
    setPicked(Boolean(resolved));
  }, [resolved, raw, placeKey]);
  const menus = placeMenusFor(places, ranks, chosen);

  return (
    <div className="place-menus">
      <input type="hidden" name="placeTo" value={picked ? finishedPlaceId(raw, chosenPlaceId(chosen), places, ranks) : ""} />
      {menus.map((menu, index) => (
        <select
          key={menu.rank}
          value={menu.value}
          aria-label={`${menu.rank} for ${raw}`}
          onChange={(event) => {
            const next = chooseRank(chosen, menu.rankIndex, event.target.value);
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
