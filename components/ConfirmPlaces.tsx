"use client";

import { useState } from "react";
import { confirmPlaces } from "@/app/import-actions";
import { ImportSaveButton, ImportSaveForm } from "@/components/ImportSave";
import type { LaterPlaceChange, RecommendedPlace } from "@/lib/place-setup";
import type { Rank } from "@/lib/types";

export function ConfirmPlaces({
  projectId,
  ranks,
  names,
  start,
  later,
  currentIds,
  usedIds,
  canConfirm,
  fileName,
  error,
}: {
  projectId: string;
  ranks: Rank[];
  names: string[];
  start: RecommendedPlace[];
  later: LaterPlaceChange | null;
  currentIds: string[];
  usedIds: string[];
  canConfirm: boolean;
  fileName: string;
  error: string;
}) {
  const [places, setPlaces] = useState<RecommendedPlace[]>(start);
  const [selected, setSelected] = useState(start[0]?.id ?? "");
  const [removed, setRemoved] = useState<string[]>([]);
  const chosen = places.find((place) => place.id === selected) ?? null;

  function rename(name: string) {
    if (!chosen) return;
    setPlaces((current) => current.map((place) => (place.id === chosen.id ? { ...place, name } : place)));
  }

  function move(parentId: string) {
    if (!chosen) return;
    setPlaces((current) => current.map((place) => (place.id === chosen.id ? { ...place, parentId: parentId || null } : place)));
  }

  function drop() {
    if (!chosen) return;
    const gone = places.filter((place) => place.id === chosen.id || under(places, place.id, chosen.id)).map((place) => place.id);
    setPlaces((current) => current.filter((place) => !gone.includes(place.id)));
    if (later) setRemoved((held) => [...held, ...gone.filter((item) => currentIds.includes(item) && !held.includes(item))]);
    setSelected("");
  }

  return (
    <ImportSaveForm kind="places" action={confirmPlaces} fileName={fileName} error={error}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="places" value={JSON.stringify(places)} />
      {removed.map((id) => (
        <input key={id} type="hidden" name="removeId" value={id} />
      ))}
      {later ? (
        <>
          <p>
            {later.add.length} to add · {later.stayed.length} stayed · {later.unnamed.length} the new file no longer names
          </p>
          {later.unnamed.length > 0 ? (
            <ul className="missing-places">
              {later.unnamed.map((place) => (
                <li key={place.id}>
                  <label className="entry check">
                    <input
                      type="checkbox"
                      checked={removed.includes(place.id)}
                      onChange={(event) =>
                        setRemoved((current) => (event.target.checked ? [...current, place.id] : current.filter((id) => id !== place.id)))
                      }
                    />
                    <span>
                      Remove {place.name}
                      {usedIds.includes(place.id) ? " · accepted records still use this place" : ""}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : null}
          {removed.some((id) => usedIds.includes(id)) ? (
            <label className="entry check">
              <input type="checkbox" name="confirmUsed" value="yes" required />
              <span>Remove places that accepted records still use.</span>
            </label>
          ) : null}
        </>
      ) : null}
      <Tree places={places} parentId={null} selected={selected} onSelect={setSelected} />
      {canConfirm && chosen ? (
        <div className="add-place">
          <p>
            {chosen.name} · {chosen.rank}
          </p>
          <label className="entry">
            <span>Name in the schedule</span>
            <select value={chosen.name} onChange={(event) => rename(event.target.value)}>
              {names.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="entry">
            <span>Sits under</span>
            <select value={chosen.parentId ?? ""} onChange={(event) => move(event.target.value)}>
              <option value="">Top</option>
              {places
                .filter((item) => item.id !== chosen.id && ranks.indexOf(item.rank) < ranks.indexOf(chosen.rank))
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {pathLabel(places, item)}
                  </option>
                ))}
            </select>
          </label>
          <button className="ghost" type="button" onClick={drop}>
            Drop
          </button>
        </div>
      ) : null}
      <div className="form-actions">
        {canConfirm ? <ImportSaveButton>Confirm</ImportSaveButton> : <p>An admin confirms the places.</p>}
      </div>
    </ImportSaveForm>
  );
}

function Tree({
  places,
  parentId,
  selected,
  onSelect,
}: {
  places: RecommendedPlace[];
  parentId: string | null;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const nodes = places.filter((place) => place.parentId === parentId);
  if (nodes.length === 0) return parentId ? null : <p className="hint">No places yet.</p>;
  return (
    <ul className={parentId ? "kids" : "tree"}>
      {nodes.map((place) => (
        <li key={place.id}>
          <button className={place.id === selected ? "place chosen" : "place"} type="button" onClick={() => onSelect(place.id)}>
            <span className="place-name">
              <strong>{place.name}</strong>
              <span className="rank">{place.rank}</span>
            </span>
          </button>
          <Tree places={places} parentId={place.id} selected={selected} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  );
}

function pathLabel(places: RecommendedPlace[], place: RecommendedPlace) {
  const names = [place.name];
  let current = place.parentId ? places.find((item) => item.id === place.parentId) : undefined;
  const seen = new Set<string>([place.id]);
  while (current && !seen.has(current.id)) {
    names.unshift(current.name);
    seen.add(current.id);
    current = current.parentId ? places.find((item) => item.id === current?.parentId) : undefined;
  }
  return names.join(" / ");
}

function under(places: RecommendedPlace[], id: string, ancestorId: string) {
  let current = places.find((place) => place.id === id);
  const seen = new Set<string>();
  while (current?.parentId && !seen.has(current.id)) {
    if (current.parentId === ancestorId) return true;
    seen.add(current.id);
    current = places.find((place) => place.id === current?.parentId);
  }
  return false;
}
