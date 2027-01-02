import { doxelPair, doxelPairs } from "./doxel-places";
import { cleanName, fillPlace, locationPieces } from "./locations";
import type { ImportDraft, LocationNode, Project, Rank } from "./types";

export type RecommendedPlace = {
  id: string;
  name: string;
  rank: Rank;
  parentId: string | null;
};

export type PlaceRecommend = {
  asked: true;
  failed: boolean;
  needKey?: boolean;
  places: RecommendedPlace[];
};

export type FloorHallChoice = { kind: string; floor: string; hallId: string };

export type LaterPlaceChange = {
  add: RecommendedPlace[];
  stayed: LocationNode[];
  unnamed: LocationNode[];
};

const PLACE_LIMIT = 400;
const NAME_LIMIT = 80;

/** A project with places already on it keeps today’s import. */
export function keepsCurrentPlaces(project: Project) {
  return project.locations.length > 0 && !project.treeFromSchedule;
}

/** No confirmed tree yet: the first file is the schedule, then Confirm places. */
export function needsFirstSchedule(project: Project) {
  return project.locations.length === 0 && !project.treeFromSchedule;
}

export function needsConfirmPlaces(project: Project) {
  if (!project.draft || project.draft.preset !== "p6-schedule") return false;
  if (keepsCurrentPlaces(project)) return false;
  if (needsFirstSchedule(project)) return true;
  return Boolean(project.treeFromSchedule) && !project.draft.treeConfirmed;
}

export function scheduleNames(draft: ImportDraft) {
  const names = new Set<string>();
  for (const path of schedulePaths(draft)) {
    for (const piece of locationPieces(path)) {
      const name = cleanName(piece);
      if (name) names.add(name);
    }
  }
  return [...names];
}

export function schedulePaths(draft: ImportDraft) {
  const index = draft.columns.findIndex((column) => column.use === "location");
  if (index < 0) return [];
  const paths: string[] = [];
  const seen = new Set<string>();
  for (const row of draft.rows) {
    const raw = (row[index] ?? "").trim();
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    paths.push(raw);
  }
  return paths;
}

export function checkRecommendedTree(
  places: RecommendedPlace[],
  ranks: Rank[],
  names: string[],
  fromFile = true,
  mustIncludeAll = fromFile,
  paths: string[] = [],
): { ok: true; places: RecommendedPlace[] } | { ok: false } {
  if (!Array.isArray(places) || places.length === 0 || places.length > PLACE_LIMIT) return { ok: false };
  const allowed = new Set(names.map(nameKey));
  const rankSet = new Set(ranks);
  const byId = new Map<string, RecommendedPlace>();
  const cleaned: RecommendedPlace[] = [];
  for (const place of places) {
    const name = cleanName(place.name ?? "");
    const id = String(place.id ?? "").trim();
    if (!id || byId.has(id) || !name || name.length > NAME_LIMIT) return { ok: false };
    if (fromFile && !allowed.has(nameKey(name))) return { ok: false };
    if (!rankSet.has(place.rank)) return { ok: false };
    const parentId = place.parentId ? String(place.parentId) : null;
    const next = { id, name, rank: place.rank, parentId };
    byId.set(id, next);
    cleaned.push(next);
  }
  if (mustIncludeAll) {
    const used = new Set(cleaned.map((place) => nameKey(place.name)));
    if (names.some((name) => !used.has(nameKey(name)))) return { ok: false };
  }
  for (const place of cleaned) {
    if (!place.parentId) continue;
    const parent = byId.get(place.parentId);
    if (!parent) return { ok: false };
    if (ranks.indexOf(parent.rank) >= ranks.indexOf(place.rank)) return { ok: false };
    if (cleaned.some((other) => other.id !== place.id && other.parentId === place.parentId && nameKey(other.name) === nameKey(place.name))) {
      return { ok: false };
    }
  }
  const tops = cleaned.filter((place) => !place.parentId);
  if (tops.some((place, index) => tops.some((other, at) => at !== index && nameKey(other.name) === nameKey(place.name)))) {
    return { ok: false };
  }
  if (hasCycle(cleaned)) return { ok: false };
  if (paths.length > 0 && !fitsPathRoles(cleaned, ranks, paths)) return { ok: false };
  return { ok: true, places: cleaned };
}

function fitsPathRoles(places: RecommendedPlace[], ranks: Rank[], paths: string[]) {
  const lowest = ranks[ranks.length - 1];
  if (!lowest) return false;
  const lastOnly = new Set<string>();
  const parents = new Set<string>();
  const sole = new Set<string>();
  for (const path of paths) {
    const pieces = locationPieces(path).map(cleanName).filter(Boolean);
    if (pieces.length === 0) continue;
    if (pieces.length === 1) {
      sole.add(nameKey(pieces[0]!));
      continue;
    }
    lastOnly.add(nameKey(pieces[pieces.length - 1]!));
    for (const piece of pieces.slice(0, -1)) parents.add(nameKey(piece));
  }
  for (const name of parents) lastOnly.delete(name);
  for (const name of sole) lastOnly.delete(name);
  const halls = places.filter((place) => place.rank === "Hall");
  for (const place of places) {
    const key = nameKey(place.name);
    if (lastOnly.has(key) && place.rank !== lowest) return false;
    if (lastOnly.has(key) && place.parentId == null && ranks.length > 1) return false;
    if (parents.has(key) && place.rank === lowest && ranks.length > 1) return false;
    if (halls.length > 0 && place.rank === "Level" && parents.has(key)) {
      const parent = place.parentId ? places.find((item) => item.id === place.parentId) : null;
      if (!parent || parent.rank !== "Hall") return false;
    }
  }
  if (halls.length > 0) {
    const levelNames = new Set(places.filter((place) => place.rank === "Level" && parents.has(nameKey(place.name))).map((place) => nameKey(place.name)));
    for (const name of levelNames) {
      const copies = places.filter((place) => place.rank === "Level" && nameKey(place.name) === name);
      if (copies.some((place) => place.parentId == null)) return false;
    }
  }
  return true;
}

export function laterConfirmStart(current: LocationNode[], recommended: RecommendedPlace[]): RecommendedPlace[] {
  const start = current.map((place) => ({ id: place.id, name: place.name, rank: place.rank, parentId: place.parentId }));
  const idMap = new Map<string, string>();
  for (const place of recommended) {
    const parent = place.parentId ? recommended.find((item) => item.id === place.parentId) : null;
    const hit = current.find((node) => samePlace(node, place, parent, current, recommended));
    if (hit) idMap.set(place.id, hit.id);
  }
  for (const place of orderedPlaces(recommended)) {
    if (idMap.has(place.id)) continue;
    const parentId = place.parentId ? idMap.get(place.parentId) ?? null : null;
    if (place.parentId && !parentId) continue;
    start.push({ id: place.id, name: place.name, rank: place.rank, parentId });
    idMap.set(place.id, place.id);
  }
  return start;
}

export function laterPlaceChanges(current: LocationNode[], recommended: RecommendedPlace[]): LaterPlaceChange {
  const add: RecommendedPlace[] = [];
  const stayed: LocationNode[] = [];
  const matched = new Set<string>();
  for (const place of recommended) {
    const parent = place.parentId ? recommended.find((item) => item.id === place.parentId) : null;
    const hit = current.find((node) => samePlace(node, place, parent, current, recommended));
    if (hit) {
      stayed.push(hit);
      matched.add(hit.id);
    } else {
      add.push(place);
    }
  }
  return {
    add,
    stayed,
    unnamed: current.filter((node) => !matched.has(node.id)),
  };
}

export function placesInUse(project: Project) {
  const used = new Set<string>();
  for (const dataset of project.datasets) {
    for (const version of dataset.versions ?? []) {
      for (const record of version.records ?? []) {
        if (record.placeId) used.add(record.placeId);
        if (record.floorId) used.add(record.floorId);
        if (record.zoneId) used.add(record.zoneId);
      }
    }
  }
  return used;
}

export function applyConfirmedTree(
  project: Project,
  places: RecommendedPlace[],
  removeIds: string[],
  confirmUsed: boolean,
): { ok: true } | { ok: false; code: string; name?: string } {
  const names = project.draft ? scheduleNames(project.draft) : places.map((place) => place.name);
  const paths = project.draft ? schedulePaths(project.draft) : [];
  const checked = checkRecommendedTree(places, project.ranks, names, true, false, paths);
  if (!checked.ok) return { ok: false, code: "bad-tree" };
  const used = placesInUse(project);
  const drop = new Set(removeIds);
  for (const id of drop) {
    if (!project.locations.some((place) => place.id === id)) continue;
    if (used.has(id) && !confirmUsed) return { ok: false, code: "place-in-use" };
  }
  if (project.locations.length === 0 || !project.treeFromSchedule) {
    project.locations = materialize(checked.places);
  } else {
    const next = project.locations.filter((place) => !drop.has(place.id) && !ancestorDropped(project.locations, place.id, drop));
    const idMap = new Map<string, string>();
    for (const place of orderedPlaces(checked.places)) {
      const parentRec = place.parentId ? checked.places.find((item) => item.id === place.parentId) : null;
      const parentId = place.parentId ? idMap.get(place.parentId) ?? existingParentId(next, parentRec, checked.places) : null;
      if (place.parentId && !parentId) return { ok: false, code: "bad-tree" };
      const existing =
        next.find((node) => node.id === place.id) ??
        next.find((node) => samePlace(node, place, parentRec, next, checked.places));
      if (existing) {
        existing.name = place.name;
        existing.rank = place.rank;
        existing.parentId = parentId;
        idMap.set(place.id, existing.id);
        continue;
      }
      if (next.some((node) => node.parentId === parentId && nameKey(node.name) === nameKey(place.name))) continue;
      const id = crypto.randomUUID();
      next.push({ id, name: place.name, rank: place.rank, parentId });
      idMap.set(place.id, id);
    }
    if (next.length > PLACE_LIMIT) return { ok: false, code: "too-many" };
    project.locations = next;
  }
  project.treeFromSchedule = true;
  if (project.draft) project.draft.treeConfirmed = true;
  return { ok: true };
}

export function matchConfirmedPlace(raw: string, draft: ImportDraft, project: Project) {
  if (!project.treeFromSchedule) return "";
  const parts = fileParts(raw, draft, project);
  if (!parts.floor) return fillPlace(raw, project.locations).placeId;
  const floors = project.locations.filter((place) => place.rank === "Level" && nameKey(place.name) === nameKey(parts.floor));
  let host = floors.length === 1 ? floors[0] : undefined;
  if (floors.length > 1) {
    const hallId = parts.hallId || savedHall(project, draft.preset || "", parts.floor);
    if (!hallId) return "";
    const underHall = floors.filter((place) => sitsUnder(project.locations, place.id, hallId) || place.parentId === hallId);
    host = underHall.length === 1 ? underHall[0] : undefined;
  }
  if (!host) return "";
  if (!parts.room || nameKey(parts.room) === nameKey(parts.floor)) return host.id;
  const hits = project.locations.filter((place) => nameKey(place.name) === nameKey(parts.room) && sitsUnder(project.locations, place.id, host.id));
  return hits.length === 1 ? hits[0]?.id ?? "" : "";
}

export function ambiguousFileFloors(draft: ImportDraft, project: Project) {
  if (!project.treeFromSchedule) return [];
  const floors = new Map<string, LocationNode[]>();
  for (const raw of fileLocationRaws(draft)) {
    const parts = fileParts(raw, draft, project);
    if (!parts.floor || parts.hallId) continue;
    const hits = project.locations.filter((place) => place.rank === "Level" && nameKey(place.name) === nameKey(parts.floor));
    if (hits.length < 2) continue;
    if (savedHall(project, draft.preset || "", parts.floor)) continue;
    floors.set(parts.floor, hits);
  }
  return [...floors.entries()].map(([floor, hits]) => ({
    floor,
    halls: hallsFor(hits, project.locations),
  }));
}

export function hallChoicesForFloor(project: Project, floor: string) {
  const hits = project.locations.filter((place) => place.rank === "Level" && nameKey(place.name) === nameKey(floor));
  return hallsFor(hits, project.locations);
}

export function floorAlreadyOnTree(name: string, project: Project) {
  return project.locations.some((place) => place.rank === "Level" && nameKey(place.name) === nameKey(name));
}

function fileParts(raw: string, draft: ImportDraft, project: Project) {
  if (draft.preset === "doxel-progress") {
    const pair = doxelPair(draft, raw);
    return { floor: pair?.floor ?? "", room: pair?.room ?? "", hallId: "" };
  }
  const pieces = locationPieces(raw).map(cleanName).filter(Boolean);
  const hall = pieces
    .map((piece) => project.locations.find((place) => place.rank === "Hall" && nameKey(place.name) === nameKey(piece)))
    .find(Boolean);
  const floor = pieces.find((piece) => project.locations.some((place) => place.rank === "Level" && nameKey(place.name) === nameKey(piece))) ?? "";
  const room = pieces.length > 1 ? pieces[pieces.length - 1] ?? "" : "";
  return { floor, room: room && nameKey(room) !== nameKey(floor) ? room : "", hallId: hall?.id ?? "" };
}

function fileLocationRaws(draft: ImportDraft) {
  if (draft.preset === "doxel-progress") return doxelPairs(draft).map((pair) => pair.raw);
  return schedulePaths(draft);
}

function savedHall(project: Project, kind: string, floor: string) {
  return (project.floorHalls ?? []).find((choice) => choice.kind === kind && nameKey(choice.floor) === nameKey(floor))?.hallId ?? "";
}

function hallsFor(floors: LocationNode[], locations: LocationNode[]) {
  const halls: LocationNode[] = [];
  for (const floor of floors) {
    const hall = hallOf(locations, floor);
    if (hall && !halls.some((item) => item.id === hall.id)) halls.push(hall);
  }
  return halls;
}

function hallOf(locations: LocationNode[], place: LocationNode) {
  const byId = new Map(locations.map((node) => [node.id, node]));
  let current: LocationNode | undefined = place;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    if (current.rank === "Hall") return current;
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return null;
}

function materialize(places: RecommendedPlace[]) {
  const ids = new Map<string, string>();
  for (const place of places) ids.set(place.id, crypto.randomUUID());
  return places.map((place) => ({
    id: ids.get(place.id)!,
    name: place.name,
    rank: place.rank,
    parentId: place.parentId ? ids.get(place.parentId) ?? null : null,
  }));
}

function samePlace(
  node: LocationNode,
  place: RecommendedPlace,
  parent: RecommendedPlace | null | undefined,
  current: LocationNode[],
  recommended: RecommendedPlace[],
) {
  if (node.rank !== place.rank || nameKey(node.name) !== nameKey(place.name)) return false;
  if (!place.parentId) return node.parentId == null;
  if (!parent) return false;
  const host = node.parentId ? current.find((item) => item.id === node.parentId) : null;
  if (!host) return false;
  const grand = parent.parentId ? recommended.find((item) => item.id === parent.parentId) : null;
  return samePlace(host, parent, grand, current, recommended);
}

function existingParentId(current: LocationNode[], parent: RecommendedPlace | null | undefined, recommended: RecommendedPlace[]) {
  if (!parent) return null;
  const grand = parent.parentId ? recommended.find((item) => item.id === parent.parentId) : null;
  return current.find((node) => samePlace(node, parent, grand, current, recommended))?.id ?? null;
}

function ancestorDropped(locations: LocationNode[], id: string, drop: Set<string>) {
  const byId = new Map(locations.map((place) => [place.id, place]));
  let current = byId.get(id);
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    if (drop.has(current.id)) return true;
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return false;
}

function orderedPlaces(places: RecommendedPlace[]) {
  const left = [...places];
  const ordered: RecommendedPlace[] = [];
  while (left.length > 0) {
    const ready = left.filter((place) => !place.parentId || ordered.some((item) => item.id === place.parentId) || !left.some((item) => item.id === place.parentId));
    if (ready.length === 0) return [...ordered, ...left];
    for (const place of ready) {
      ordered.push(place);
      left.splice(left.indexOf(place), 1);
    }
  }
  return ordered;
}

function hasCycle(places: RecommendedPlace[]) {
  const byId = new Map(places.map((place) => [place.id, place]));
  for (const place of places) {
    const seen = new Set<string>();
    let current: RecommendedPlace | undefined = place;
    while (current?.parentId) {
      if (seen.has(current.id)) return true;
      seen.add(current.id);
      current = byId.get(current.parentId);
    }
  }
  return false;
}

function sitsUnder(locations: LocationNode[], id: string, ancestorId: string) {
  const byId = new Map(locations.map((place) => [place.id, place]));
  const seen = new Set<string>();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    if (current.parentId === ancestorId) return true;
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return false;
}

function nameKey(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}
