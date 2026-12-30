import type { ImportDraft, LocationNode, Project, Rank } from "./types";

export type DoxelPair = {
  raw: string;
  label: string;
  floor: string;
  room: string;
  count: number;
};

export type MissingPlace = {
  room: string;
  floor: string;
  floorId: string;
  rank: Rank;
};

export function doxelPlaceKey(floor: string, room: string) {
  const floorName = floor.trim();
  const roomName = room.trim();
  if (!roomName || rollupName(roomName)) return floorName;
  return `${floorName} · ${roomName}`;
}

const pairCache = new WeakMap<ImportDraft, { pairs: DoxelPair[]; byRaw: Map<string, DoxelPair> }>();

export function doxelPairs(draft: ImportDraft): DoxelPair[] {
  return cachedPairs(draft).pairs;
}

export function doxelPair(draft: ImportDraft, raw: string) {
  return cachedPairs(draft).byRaw.get(raw);
}

function cachedPairs(draft: ImportDraft) {
  const hit = pairCache.get(draft);
  if (hit) return hit;
  const floorAt = draft.columns.findIndex((column) => column.use === "floor");
  const roomAt = draft.columns.findIndex((column) => column.use === "zone");
  const counts = new Map<string, DoxelPair>();
  for (const row of draft.rows) {
    const floor = (floorAt >= 0 ? row[floorAt] ?? "" : "").trim();
    const room = (roomAt >= 0 ? row[roomAt] ?? "" : "").trim();
    if (rollupName(floor)) continue;
    const roomName = rollupName(room) ? "" : room;
    const raw = doxelPlaceKey(floor, roomName);
    const current = counts.get(raw) ?? { raw, label: raw, floor, room: roomName, count: 0 };
    current.count += 1;
    counts.set(raw, current);
  }
  const pairs = [...counts.values()];
  const cached = { pairs, byRaw: counts };
  pairCache.set(draft, cached);
  return cached;
}

export function matchDoxelPlace(floor: string, room: string, locations: LocationNode[]) {
  const floors = locations.filter((place) => place.name.trim() === floor.trim());
  if (floors.length !== 1) return "";
  const host = floors[0];
  if (!host) return "";
  if (!room.trim() || rollupName(room)) return host.id;
  const hits = locations.filter((place) => place.name.trim() === room.trim() && under(locations, place.id, host.id));
  return hits.length === 1 ? hits[0]?.id ?? "" : "";
}

export function missingDoxelPlaces(draft: ImportDraft, project: Project): MissingPlace[] {
  const pairs = doxelPairs(draft).filter((pair) => pair.room);
  const missing: MissingPlace[] = [];
  for (const pair of pairs) {
    const floors = project.locations.filter((place) => place.name.trim() === pair.floor);
    if (floors.length !== 1 || !floors[0]) continue;
    const host = floors[0];
    if (project.locations.some((place) => place.name.trim() === pair.room && under(project.locations, place.id, host.id))) continue;
    const rank = rankBelow(project.ranks, host.rank);
    if (!rank) continue;
    if (missing.some((item) => item.room === pair.room && item.floorId === host.id)) continue;
    missing.push({ room: pair.room, floor: pair.floor, floorId: host.id, rank });
  }
  return missing.sort((a, b) => a.floor.localeCompare(b.floor) || a.room.localeCompare(b.room));
}

function rollupName(raw: string) {
  const key = raw.trim().toLowerCase();
  return key === "" || key === "all";
}

function under(locations: LocationNode[], id: string, ancestorId: string) {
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

function rankBelow(ranks: Rank[], rank: Rank) {
  const at = ranks.indexOf(rank);
  if (at < 0 || at === ranks.length - 1) return null;
  return ranks[at + 1] ?? null;
}
