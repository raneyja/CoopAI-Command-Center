import type { Fail, LocationNode, Ok, Project, Rank } from "./types";

const NAME_LIMIT = 80;
const PLACE_LIMIT = 400;

export function cleanName(value: string) {
  return value.replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim();
}

export function listPieces(value: string) {
  return value
    .split(/[,\r\n]+/)
    .map(cleanName)
    .filter((name) => name.length > 0);
}

export function structureHelp(ranks: Rank[]) {
  if (ranks.length === 1) {
    return `Every place is a ${ranks[0].toLowerCase()}.`;
  }
  return `Places follow ${ranks.join(" → ")}. A place can sit with nothing under it.`;
}

export function summarizePlaces(project: Project) {
  if (project.locations.length === 0) return "No places yet";
  const parts: string[] = [];
  for (const rank of project.ranks) {
    const nodes = project.locations.filter((node) => node.rank === rank);
    if (nodes.length === 0) continue;
    const withChildren = nodes.filter((node) =>
      project.locations.some((item) => item.parentId === node.id),
    );
    const bare = nodes
      .filter((node) => !project.locations.some((item) => item.parentId === node.id))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    if (withChildren.length > 0 && bare.length > 0) {
      parts.push(countLabel(withChildren.length, rank));
      for (const node of bare) parts.push(node.name);
    } else {
      parts.push(countLabel(nodes.length, rank));
    }
  }
  return parts.join(" · ");
}

export function addPlace(
  project: Project,
  input: { id: string; name: string; rank: Rank; parentId: string | null },
): Ok | Fail {
  const name = cleanName(input.name);
  if (!name) return { ok: false, code: "need-place-name" };
  if (name.length > NAME_LIMIT) return { ok: false, code: "short-name" };
  if (!project.ranks.includes(input.rank)) {
    return { ok: false, code: "bad-rank", structureId: project.structureId };
  }
  if (project.locations.length >= PLACE_LIMIT) return { ok: false, code: "too-many" };

  const parentRank = rankAbove(project.ranks, input.rank);
  if (!parentRank) {
    if (input.parentId) return { ok: false, code: "at-top", child: input.rank };
  } else if (!input.parentId) {
    const available = project.locations.some((node) => node.rank === parentRank);
    if (!available) return { ok: false, code: "need-above", parent: parentRank };
    return { ok: false, code: "belongs", child: input.rank, parent: parentRank };
  } else {
    const parent = project.locations.find((node) => node.id === input.parentId);
    if (!parent || parent.rank !== parentRank) {
      const available = project.locations.some((node) => node.rank === parentRank);
      if (!available) return { ok: false, code: "need-above", parent: parentRank };
      return { ok: false, code: "belongs", child: input.rank, parent: parentRank };
    }
  }

  const parentId = parentRank ? input.parentId : null;
  if (siblingNamed(project.locations, parentId, name)) {
    return { ok: false, code: "dup-place", name };
  }

  project.locations.push({
    id: input.id,
    name,
    rank: input.rank,
    parentId,
  });
  return { ok: true };
}

export function renamePlace(project: Project, id: string, rawName: string): Ok | Fail {
  const node = project.locations.find((item) => item.id === id);
  if (!node) return { ok: false, code: "missing-place" };
  const name = cleanName(rawName);
  if (!name) return { ok: false, code: "need-place-name" };
  if (name.length > NAME_LIMIT) return { ok: false, code: "short-name" };
  const taken = project.locations.some(
    (item) =>
      item.id !== id &&
      item.parentId === node.parentId &&
      item.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) return { ok: false, code: "dup-place", name };
  node.name = name;
  return { ok: true };
}

export function removePlace(project: Project, id: string): Ok | Fail {
  if (!project.locations.some((node) => node.id === id)) {
    return { ok: false, code: "missing-place" };
  }
  const drop = new Set<string>();
  const walk = (current: string) => {
    drop.add(current);
    for (const node of project.locations) {
      if (node.parentId === current) walk(node.id);
    }
  };
  walk(id);
  project.locations = project.locations.filter((node) => !drop.has(node.id));
  return { ok: true };
}

export function cleanProjectName(value: string): Ok | Fail {
  const name = cleanName(value);
  if (!name) return { ok: false, code: "need-project-name" };
  if (name.length > NAME_LIMIT) return { ok: false, code: "short-name" };
  return { ok: true };
}

export function placePath(nodes: { id: string; name: string; parentId: string | null }[], id: string) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const names: string[] = [];
  const seen = new Set<string>();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    names.push(current.name);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return names.reverse().join(" · ");
}

export function ancestorIds(nodes: LocationNode[], id: string) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const ids: string[] = [];
  const seen = new Set<string>();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    ids.push(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return ids.reverse();
}

/** Place ids lined up with the project ranks. An unused rank stays empty. */
export function chosenForRanks(nodes: LocationNode[], ranks: Rank[], ids: string[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const chosen = ranks.map(() => "");
  for (const id of ids) {
    const node = byId.get(id);
    if (!node) continue;
    const index = ranks.indexOf(node.rank);
    if (index >= 0) chosen[index] = node.id;
  }
  return chosen;
}

export type PlaceMenu = {
  rank: Rank;
  rankIndex: number;
  options: LocationNode[];
  value: string;
};

/** Menus follow the places on the tree. An unused rank does not hide the ranks under it. */
export function placeMenusFor(nodes: LocationNode[], ranks: Rank[], chosen: string[]): PlaceMenu[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const chosenIds = chosen.filter(Boolean);
  const menus: PlaceMenu[] = [];
  let parentId: string | null = null;
  const seen = new Set<string>();
  while (true) {
    const children = nodes.filter((node) => node.parentId === parentId);
    if (children.length === 0) break;
    const next = chosenIds.find((id) => {
      const node = byId.get(id);
      return Boolean(node && node.parentId === parentId && !seen.has(id));
    });
    if (next) {
      const node = byId.get(next);
      if (!node) break;
      const rankIndex = ranks.indexOf(node.rank);
      menus.push({
        rank: node.rank,
        rankIndex: rankIndex >= 0 ? rankIndex : 0,
        options: children.filter((child) => child.rank === node.rank).sort((a, b) => comparePlaceNames(a.name, b.name)),
        value: next,
      });
      seen.add(next);
      parentId = next;
      continue;
    }
    const rank = ranks.find((item) => children.some((child) => child.rank === item)) ?? children[0]?.rank;
    if (!rank) break;
    const rankIndex = ranks.indexOf(rank);
    menus.push({
      rank,
      rankIndex: rankIndex >= 0 ? rankIndex : 0,
      options: children.filter((child) => child.rank === rank).sort((a, b) => comparePlaceNames(a.name, b.name)),
      value: "",
    });
    break;
  }
  return menus;
}

export function placesUnder(nodes: LocationNode[], rank: Rank, parentId: string | null) {
  return nodes
    .filter((node) => node.rank === rank && node.parentId === parentId)
    .sort((a, b) => comparePlaceNames(a.name, b.name));
}

export function comparePlaceNames(left: string, right: string) {
  const a = nameChunks(left);
  const b = nameChunks(right);
  const count = Math.max(a.length, b.length);
  for (let index = 0; index < count; index += 1) {
    const one = a[index];
    const two = b[index];
    if (one == null) return -1;
    if (two == null) return 1;
    const oneNumber = /^\d+$/.test(one);
    const twoNumber = /^\d+$/.test(two);
    if (oneNumber && twoNumber) {
      const diff = Number(one) - Number(two);
      if (diff !== 0) return diff;
      continue;
    }
    const order = one.localeCompare(two, undefined, { sensitivity: "base" });
    if (order !== 0) return order;
  }
  return 0;
}

export function finishedPlaceId(raw: string, placeId: string, places: LocationNode[], ranks: Rank[]) {
  if (!placeId) return "";
  const place = places.find((item) => item.id === placeId);
  if (!place) return "";
  const pieces = locationPieces(raw);
  const last = placeKey(pieces[pieces.length - 1] ?? "");
  if (last && placeKey(place.name) === last) return placeId;
  const deepest = ranks[ranks.length - 1];
  if (deepest && place.rank === deepest) return placeId;
  return "";
}

function nameChunks(value: string) {
  return value.trim().match(/\d+|\D+/g) ?? [];
}

export function chosenPlaceId(ids: string[]) {
  for (let index = ids.length - 1; index >= 0; index -= 1) {
    if (ids[index]) return ids[index];
  }
  return "";
}

export function chooseRank(current: string[], index: number, value: string) {
  const next = current.slice(0, index);
  next[index] = value;
  return next;
}

export function locationUnconfirmed(raw: string) {
  return /\b(location confirmation pending|confirmation pending|location not confirmed|location not supplied)\b/i.test(raw);
}

export function fillPlace(raw: string, nodes: LocationNode[]) {
  if (locationUnconfirmed(raw)) return { ids: [] as string[], placeId: "" };
  const pieces = locationPieces(raw);
  if (pieces.length === 0 || pieces.some((piece) => !piece)) return { ids: [] as string[], placeId: "" };
  const last = placeKey(pieces[pieces.length - 1] ?? "");
  let candidates = nodes.filter((node) => placeKey(node.name) === last);
  if (candidates.length === 0) return { ids: [] as string[], placeId: "" };
  if (pieces.length === 1) {
    if (candidates.length !== 1) return { ids: [] as string[], placeId: "" };
    return matched(nodes, candidates[0].id);
  }
  for (const piece of pieces.slice(0, -1)) {
    const key = placeKey(piece);
    const levels = nodes.filter((node) => node.rank === "Level" && placeKey(node.name) === key);
    if (levels.length > 0) {
      candidates = candidates.filter((node) => levels.some((level) => sitsUnder(nodes, node.id, level.id)));
      if (candidates.length === 0) return { ids: [] as string[], placeId: "" };
      continue;
    }
    const parents = nodes.filter((node) => placeKey(node.name) === key);
    if (parents.length === 0) continue;
    const narrowed = candidates.filter((node) => parents.some((parent) => sitsUnder(nodes, node.id, parent.id)));
    if (narrowed.length > 0) candidates = narrowed;
  }
  if (candidates.length !== 1 || !candidates[0]) return { ids: [] as string[], placeId: "" };
  return matched(nodes, candidates[0].id);
}

export function locationPieces(raw: string) {
  const text = raw.trim();
  if (!text) return [];
  return text.split(/ \/ |>|·/).map((piece) => piece.trim());
}

export function matchCompany(raw: string, companies: string[]) {
  const key = placeKey(raw);
  if (!key) return "";
  const hits = companies.filter((company) => placeKey(company) === key);
  return hits.length === 1 ? hits[0] : "";
}

function matched(nodes: LocationNode[], id: string) {
  return { ids: ancestorIds(nodes, id), placeId: id };
}

function sitsUnder(nodes: LocationNode[], id: string, ancestorId: string) {
  return id !== ancestorId && ancestorIds(nodes, id).includes(ancestorId);
}

function placeKey(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function rankAbove(ranks: Rank[], child: Rank): Rank | null {
  const index = ranks.indexOf(child);
  if (index <= 0) return null;
  return ranks[index - 1];
}

function siblingNamed(nodes: LocationNode[], parentId: string | null, name: string) {
  return nodes.some(
    (node) => node.parentId === parentId && node.name.toLowerCase() === name.toLowerCase(),
  );
}

function countLabel(count: number, rank: Rank) {
  const word = count === 1 ? rank.toLowerCase() : `${rank.toLowerCase()}s`;
  return `${count} ${word}`;
}
