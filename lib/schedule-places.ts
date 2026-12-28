import { ancestorIds, fillPlace, locationPieces } from "./locations";
import type { ImportDraft, LocationNode, Project, Rank } from "./types";

export type MissingSchedulePlace = {
  room: string;
  floor: string;
  floorId: string;
  rank: Rank;
};

export function missingSchedulePlaces(draft: ImportDraft, project: Project): MissingSchedulePlace[] {
  if (draft.preset !== "p6-schedule") return [];
  const index = draft.columns.findIndex((column) => column.use === "location");
  if (index < 0) return [];
  const seen = new Set<string>();
  const missing: MissingSchedulePlace[] = [];
  for (const row of draft.rows) {
    const raw = (row[index] ?? "").trim();
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    if (fillPlace(raw, project.locations).placeId) continue;
    const place = missingParent(raw, project);
    if (!place) continue;
    if (missing.some((item) => item.room === place.room && item.floorId === place.floorId)) continue;
    missing.push(place);
  }
  return missing.sort((a, b) => a.floor.localeCompare(b.floor) || a.room.localeCompare(b.room));
}

function missingParent(raw: string, project: Project): MissingSchedulePlace | null {
  const pieces = locationPieces(raw);
  if (pieces.length === 0 || pieces.some((piece) => !piece)) return null;
  const room = pieces[pieces.length - 1] ?? "";
  if (!room || room.length > 80) return null;
  const level = namedLevel(pieces.slice(0, -1), project.locations);
  if (level) {
    if (!hallAgrees(pieces.slice(0, -1), project.locations, level.id)) return null;
    const rank = rankBelow(project.ranks, level.rank);
    if (!rank || rank === "Level") return null;
    if (project.locations.some((place) => place.rank === "Level" && placeKey(place.name) === placeKey(room))) return null;
    return { room, floor: level.name, floorId: level.id, rank };
  }
  if (pieces.length !== 1) return null;
  const buildings = project.locations.filter((place) => place.rank === "Building");
  if (buildings.length !== 1 || !buildings[0]) return null;
  const rank = rankBelow(project.ranks, "Building");
  if (!rank || !project.ranks.includes(rank)) return null;
  return { room, floor: buildings[0].name, floorId: buildings[0].id, rank };
}

function namedLevel(pieces: string[], locations: LocationNode[]) {
  const names = pieces.map(placeKey);
  const levels = locations.filter((place) => place.rank === "Level" && names.includes(placeKey(place.name)));
  const uniqueNames = [...new Set(levels.map((place) => placeKey(place.name)))];
  if (uniqueNames.length !== 1) return null;
  let hits = levels.filter((place) => placeKey(place.name) === uniqueNames[0]);
  if (hits.length !== 1) {
    const halls = locations.filter((place) => place.rank === "Hall" && names.includes(placeKey(place.name)));
    if (halls.length === 0) return null;
    hits = hits.filter((level) => halls.some((hall) => sitsUnder(locations, level.id, hall.id)));
  }
  return hits.length === 1 ? hits[0] ?? null : null;
}

function hallAgrees(pieces: string[], locations: LocationNode[], levelId: string) {
  for (const piece of pieces) {
    const hits = locations.filter((place) => place.rank === "Hall" && placeKey(place.name) === placeKey(piece));
    if (hits.length === 0) continue;
    if (!hits.some((hall) => sitsUnder(locations, levelId, hall.id))) return false;
  }
  return true;
}

function sitsUnder(locations: LocationNode[], id: string, ancestorId: string) {
  return id !== ancestorId && ancestorIds(locations, id).includes(ancestorId);
}

function rankBelow(ranks: Rank[], rank: Rank) {
  const at = ranks.indexOf(rank);
  if (at < 0 || at === ranks.length - 1) return null;
  return ranks[at + 1] ?? null;
}

function placeKey(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}
