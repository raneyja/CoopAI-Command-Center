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

export function placesUnder(nodes: LocationNode[], rank: Rank, parentId: string | null) {
  return nodes
    .filter((node) => node.rank === rank && node.parentId === parentId)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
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

export function fillPlace(raw: string, nodes: LocationNode[]) {
  const pieces = locationPieces(raw);
  let chosen = "";
  let ids: string[] = [];
  let matchedLast = false;
  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index];
    if (!piece) break;
    const hits = nodes.filter((node) => placeKey(node.name) === placeKey(piece) && underPlace(nodes, node, chosen));
    if (hits.length !== 1) break;
    chosen = hits[0].id;
    ids = ancestorIds(nodes, chosen);
    matchedLast = index === pieces.length - 1;
  }
  return { ids, placeId: matchedLast ? chosen : "" };
}

export function matchCompany(raw: string, companies: string[]) {
  const key = placeKey(raw);
  if (!key) return "";
  const hits = companies.filter((company) => placeKey(company) === key);
  return hits.length === 1 ? hits[0] : "";
}

function locationPieces(raw: string) {
  const text = raw.trim();
  if (!text) return [];
  if (!text.includes(">")) return [text];
  return text.split(">").map((piece) => piece.trim());
}

function placeKey(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function underPlace(nodes: LocationNode[], node: LocationNode, ancestorId: string) {
  if (!ancestorId) return true;
  const byId = new Map(nodes.map((item) => [item.id, item]));
  const seen = new Set<string>();
  let current = node.parentId ? byId.get(node.parentId) : undefined;
  while (current && !seen.has(current.id)) {
    if (current.id === ancestorId) return true;
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return false;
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
