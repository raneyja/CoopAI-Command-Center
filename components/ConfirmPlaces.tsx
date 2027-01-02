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
  const [removed, setRemoved] = useState<string[]>([]);

  function rename(id: string, name: string) {
    setPlaces((current) => current.map((place) => (place.id === id ? { ...place, name } : place)));
  }

  function drop(id: string) {
    const gone = places.filter((place) => place.id === id || under(places, place.id, id)).map((place) => place.id);
    setPlaces((current) => current.filter((place) => !gone.includes(place.id)));
    if (later) setRemoved((held) => [...held, ...gone.filter((item) => currentIds.includes(item) && !held.includes(item))]);
  }

  function move(id: string, parentId: string) {
    setPlaces((current) => current.map((place) => (place.id === id ? { ...place, parentId: parentId || null } : place)));
  }

  function add(name: string, rank: Rank, parentId: string) {
    setPlaces((current) => [...current, { id: crypto.randomUUID(), name, rank, parentId: parentId || null }]);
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
      <Tree places={places} ranks={ranks} parentId={null} canEdit={canConfirm} onRename={rename} onDrop={drop} onMove={move} />
      {canConfirm ? <AddFromNames names={names} ranks={ranks} places={places} onAdd={add} /> : null}
      <div className="form-actions">
        {canConfirm ? <ImportSaveButton>Confirm</ImportSaveButton> : <p>An admin confirms the places.</p>}
      </div>
    </ImportSaveForm>
  );
}

function Tree({
  places,
  ranks,
  parentId,
  canEdit,
  onRename,
  onDrop,
  onMove,
}: {
  places: RecommendedPlace[];
  ranks: Rank[];
  parentId: string | null;
  canEdit: boolean;
  onRename: (id: string, name: string) => void;
  onDrop: (id: string) => void;
  onMove: (id: string, parentId: string) => void;
}) {
  const nodes = places.filter((place) => place.parentId === parentId);
  if (nodes.length === 0) return parentId ? null : <p className="hint">No places yet.</p>;
  return (
    <ul className={parentId ? "kids" : "tree confirm-tree"}>
      {nodes.map((place) => (
        <li key={place.id}>
          <div className="place">
            <div className="place-name">
              {canEdit ? (
                <input value={place.name} onChange={(event) => onRename(place.id, event.target.value)} aria-label={`Rename ${place.name}`} />
              ) : (
                <strong>{place.name}</strong>
              )}
              <span className="rank">{place.rank}</span>
            </div>
            {canEdit ? (
              <>
                <select
                  value={place.parentId ?? ""}
                  onChange={(event) => onMove(place.id, event.target.value)}
                  aria-label={`Move ${place.name}`}
                >
                  <option value="">Top</option>
                  {places
                    .filter((item) => item.id !== place.id && ranks.indexOf(item.rank) < ranks.indexOf(place.rank))
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {pathLabel(places, item)}
                      </option>
                    ))}
                </select>
                <button className="ghost" type="button" onClick={() => onDrop(place.id)}>
                  Drop
                </button>
              </>
            ) : null}
          </div>
          <Tree places={places} ranks={ranks} parentId={place.id} canEdit={canEdit} onRename={onRename} onDrop={onDrop} onMove={onMove} />
        </li>
      ))}
    </ul>
  );
}

function AddFromNames({
  names,
  ranks,
  places,
  onAdd,
}: {
  names: string[];
  ranks: Rank[];
  places: RecommendedPlace[];
  onAdd: (name: string, rank: Rank, parentId: string) => void;
}) {
  const [name, setName] = useState(names[0] ?? "");
  const [rank, setRank] = useState<Rank>(ranks[0]!);
  const [parentId, setParentId] = useState("");
  if (names.length === 0) return null;
  return (
    <div className="add-place">
      <label className="entry">
        <span>Name in the schedule</span>
        <select value={name} onChange={(event) => setName(event.target.value)}>
          {names.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>
      <label className="entry">
        <span>Kind</span>
        <select value={rank} onChange={(event) => setRank(event.target.value as Rank)}>
          {ranks.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>
      <label className="entry">
        <span>Sits under</span>
        <select value={parentId} onChange={(event) => setParentId(event.target.value)}>
          <option value="">Top</option>
          {places
            .filter((place) => ranks.indexOf(place.rank) < ranks.indexOf(rank))
            .map((place) => (
              <option key={place.id} value={place.id}>
                {pathLabel(places, place)}
              </option>
            ))}
        </select>
      </label>
      <button className="ghost" type="button" onClick={() => name && onAdd(name, rank, parentId)}>
        Add
      </button>
    </div>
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
