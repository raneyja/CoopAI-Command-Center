import { doxelPairs, matchDoxelPlace } from "./doxel-places";
import { matchConfirmedDoxel } from "./place-setup";
import { fillPlace, locationPieces, locationUnconfirmed, matchCompany } from "./locations";
import { knownName } from "./name-match";
import type { ImportDraft, LocationNode, Project, Rank } from "./types";

export type MissingTrade = { kind: "trade"; name: string };
export type MissingCompany = { kind: "company"; name: string };
export type PlaceOffer = {
  kind: "place";
  key: string;
  name: string;
  rank: Rank | "";
  parentId: string;
  parentName: string;
  parentRank: Rank | "";
  underName: string;
  needsRank: boolean;
  needsParent: boolean;
};
export type MissingValue = MissingTrade | MissingCompany | PlaceOffer;

export type ConfirmedValue =
  | { kind: "trade"; name: string }
  | { kind: "company"; name: string }
  | { kind: "place"; name: string; rank: string; parentId: string; parentName: string; parentRank: string; underName: string };

const NAME_LIMIT = 80;
const PLACE_LIMIT = 400;
const LIST_LIMIT = 200;

export function missingValues(draft: ImportDraft, project: Project): MissingValue[] {
  const trades = missingNames(fileNames(draft, "trade"), project.trades, (raw, list) => matchList(raw, list) ?? (knownName(project, "trade", raw, list) || null));
  const companies = missingNames(fileNames(draft, "company"), project.companies, (raw, list) => matchCompany(raw, list) || knownName(project, "company", raw, list) || null);
  return [
    ...trades.map((name) => ({ kind: "trade" as const, name })),
    ...companies.map((name) => ({ kind: "company" as const, name })),
    ...missingPlaces(draft, project),
  ];
}

export function missingPlaces(draft: ImportDraft, project: Project): PlaceOffer[] {
  const offers = missingPlacesFor(locationRaws(draft), project, draft);
  if (!project.treeFromSchedule) return offers;
  return offers.filter((offer) => !alreadyOnTree(offer, project));
}

export function missingPlacesFor(raws: string[], project: Project, draft: ImportDraft | null = null): PlaceOffer[] {
  const offers: PlaceOffer[] = [];
  for (const raw of raws) {
    if (draft ? resolvePlace(draft, raw, project) : fillPlace(raw, project.locations).placeId) continue;
    for (const offer of offersForRaw(raw, draft, project)) remember(offers, offer);
  }
  return offers.sort(
    (left, right) =>
      rankIndex(project.ranks, left.rank) - rankIndex(project.ranks, right.rank) ||
      left.name.localeCompare(right.name, undefined, { sensitivity: "base" }),
  );
}

export function placeGap(raw: string, project: Project, draft?: ImportDraft | null) {
  if (!raw.trim()) return "";
  if (draft && resolvePlace(draft, raw, project)) return "";
  if (!draft && fillPlace(raw, project.locations).placeId) return "";
  const missing = (draft ? missingPlacesFor([raw], project, draft) : offersForRaw(raw, draft ?? null, project)).filter(
    (offer) => !project.treeFromSchedule || !alreadyOnTree(offer, project),
  );
  if (missing.length === 0) return "";
  const names = [...new Set(missing.map((offer) => offer.name))];
  if (names.length === 1) return `The project does not have ${names[0]} yet.`;
  return `The project does not have ${names.join(", ")} yet.`;
}

export function applyMissingValues(project: Project, confirmed: ConfirmedValue[]) {
  let added = 0;
  let skipped = 0;
  let reason = "";
  for (const item of confirmed) {
    if (item.kind !== "trade" && item.kind !== "company") continue;
    const result = addListName(project, item.kind === "trade" ? "trades" : "companies", item.name);
    if (result === "added") added += 1;
    else if (result !== "exists") {
      skipped += 1;
      reason = reason || result;
    }
  }
  const places = confirmed
    .filter((item): item is Extract<ConfirmedValue, { kind: "place" }> => item.kind === "place")
    .sort((left, right) => rankIndex(project.ranks, left.rank) - rankIndex(project.ranks, right.rank));
  const addedIds = new Map<string, string>();
  for (const item of places) {
    const result = addConfirmedPlace(project, item, addedIds);
    if (result === "added") added += 1;
    else if (result !== "exists") {
      skipped += 1;
      reason = reason || result;
    }
  }
  return { added, skipped, reason };
}

export function matchAddedValues(project: Project) {
  const draft = project.draft;
  if (!draft) return;
  const saved = project.datasets.find((item) => item.name.toLowerCase() === draft.datasetName.toLowerCase()) ?? null;
  matchKind(draft, project, saved, "places");
  matchKind(draft, project, saved, "trades");
  matchKind(draft, project, saved, "companies");
}

function matchKind(
  draft: ImportDraft,
  project: Project,
  saved: Project["datasets"][number] | null,
  kind: "places" | "trades" | "companies",
) {
  const use = kind === "places" ? "location" : kind === "trades" ? "trade" : "company";
  for (const raw of fileNames(draft, use)) {
    if (draft[kind].some((choice) => choice.raw === raw && choice.to)) continue;
    if (saved?.[kind].some((choice) => choice.raw === raw && choice.to)) continue;
    const to =
      kind === "places" ? resolvePlace(draft, raw, project) : kind === "trades" ? matchList(raw, project.trades) ?? (knownName(project, "trade", raw, project.trades) || null) : matchCompany(raw, project.companies) || knownName(project, "company", raw, project.companies) || null;
    if (!to) continue;
    const at = draft[kind].findIndex((choice) => choice.raw === raw);
    if (at < 0) draft[kind].push({ raw, to });
    else draft[kind][at] = { raw, to };
  }
}

function offersForRaw(raw: string, draft: ImportDraft | null, project: Project): PlaceOffer[] {
  const pieces = piecesFor(raw, draft);
  if (pieces.length === 0 || pieces.some((piece) => !piece)) return [];
  if (pieces.length === 1) return onePartOffer(pieces[0] ?? "", project);

  const assigned = pieces.map((name, index) => ({
    name,
    last: index === pieces.length - 1,
    rank: knownRank(name, project.locations),
  }));
  const floorNamed = assigned.some((piece) => piece.rank === "Level");
  for (const piece of assigned) {
    if (!piece.rank && piece.last && floorNamed && project.ranks.includes("Zone")) piece.rank = "Zone";
  }
  const unconfirmed = assigned.some((piece) => !piece.last && !piece.rank);

  const offers: PlaceOffer[] = [];
  for (const piece of assigned) {
    if (piece.rank) continue;
    remember(
      offers,
      offerOf(piece.name, "", {
        parentId: "",
        parentName: "",
        parentRank: "",
        underName: named(assigned, "Hall"),
        needsParent: true,
      }, true),
    );
  }
  if (unconfirmed) return offers;

  const building = hostOf(project, "Building", named(assigned, "Building"), null);
  const hallName = named(assigned, "Hall");
  const hallHits = hallName ? hosts(project.locations, hallName, "Hall").filter((place) => !building || place.parentId === building.id) : [];
  let hall = hallHits.length === 1 ? hallHits[0] ?? null : null;
  if (hallName && project.ranks.includes("Hall") && hallHits.length === 0) {
    const parent = parentSlot(project, "Hall", building);
    remember(offers, offerOf(hallName, "Hall", parent, false));
  }

  const floorName = named(assigned, "Level");
  let floor = floorName && hall ? hostOf(project, "Level", floorName, hall) : null;
  if (floorName && !floor && !hallName) {
    const levels = hosts(project.locations, floorName, "Level").filter((place) => pathAgrees(place, assigned, project.locations));
    floor = levels.length === 1 ? levels[0] ?? null : null;
  }
  if (floorName && !floor && hallHits.length > 1) {
    const underNamedHall = hosts(project.locations, floorName, "Level").filter((place) => hallHits.some((item) => item.id === place.parentId));
    floor = underNamedHall.length === 1 ? underNamedHall[0] ?? null : null;
  }
  if (floorName && project.ranks.includes("Level") && !floor) {
    if (hall) {
      remember(
        offers,
        offerOf(floorName, "Level", {
          parentId: hall.id,
          parentName: hall.name,
          parentRank: "Hall",
          underName: hall.name,
          needsParent: false,
        }, false),
      );
    } else if (hallName) {
      remember(
        offers,
        offerOf(floorName, "Level", {
          parentId: "",
          parentName: hallName,
          parentRank: "Hall",
          underName: hallName,
          needsParent: false,
        }, false),
      );
    } else if (!project.ranks.includes("Hall")) {
      const parent = parentSlot(project, "Level", building);
      remember(offers, offerOf(floorName, "Level", parent, false));
    } else {
      remember(
        offers,
        offerOf(floorName, "Level", {
          parentId: "",
          parentName: "",
          parentRank: "Hall",
          underName: "",
          needsParent: true,
        }, false),
      );
    }
  }

  const last = assigned[assigned.length - 1];
  if (last?.rank === "Zone" && floorName && (floor || hallName)) {
    const roomHere = floor
      ? project.locations.some((place) => place.rank === "Zone" && place.parentId === floor?.id && nameKey(place.name) === nameKey(last.name))
      : false;
    if (!roomHere) {
      remember(
        offers,
        offerOf(last.name, "Zone", {
          parentId: floor?.id ?? "",
          parentName: floorName,
          parentRank: "Level",
          underName: hallName,
          needsParent: false,
        }, false),
      );
    }
  }
  return offers;
}

function onePartOffer(name: string, project: Project): PlaceOffer[] {
  if (!name) return [];
  const rank = knownRank(name, project.locations);
  if (rank) {
    if (hosts(project.locations, name, rank).length > 0) return [];
    return [offerOf(name, rank, parentSlot(project, rank, null), false)];
  }
  const top = project.ranks[0];
  const tops = top ? project.locations.filter((place) => place.rank === top) : [];
  const parent =
    tops.length === 1 && tops[0]
      ? { parentId: tops[0].id, parentName: tops[0].name, parentRank: tops[0].rank, underName: "", needsParent: false }
      : { parentId: "", parentName: "", parentRank: top ?? "", underName: "", needsParent: Boolean(project.ranks[1]) };
  const under = project.ranks[1] ?? "";
  return [offerOf(name, under, parent, !under)];
}

function parentSlot(project: Project, rank: Rank, knownParent: LocationNode | null) {
  const above = parentRank(project.ranks, rank);
  if (!above) return { parentId: "", parentName: "", parentRank: "" as Rank | "", underName: "", needsParent: false };
  if (knownParent && knownParent.rank === above) {
    return { parentId: knownParent.id, parentName: knownParent.name, parentRank: above, underName: "", needsParent: false };
  }
  const choices = project.locations.filter((place) => place.rank === above);
  if (choices.length === 1 && choices[0]) {
    return { parentId: choices[0].id, parentName: choices[0].name, parentRank: above, underName: "", needsParent: false };
  }
  return { parentId: "", parentName: "", parentRank: above, underName: "", needsParent: choices.length !== 1 };
}

function hostOf(project: Project, rank: Rank, name: string, parent: LocationNode | null) {
  if (!name || !project.ranks.includes(rank)) return null;
  let found = hosts(project.locations, name, rank);
  if (parent) found = found.filter((place) => place.parentId === parent.id);
  return found.length === 1 ? found[0] ?? null : null;
}

function pathAgrees(place: LocationNode, pieces: { name: string; rank: Rank | ""; last: boolean }[], locations: LocationNode[]) {
  const ancestors = new Set<string>();
  const byId = new Map(locations.map((item) => [item.id, item]));
  const seen = new Set<string>();
  let current: LocationNode | undefined = place;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    ancestors.add(nameKey(current.name));
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return pieces.every((piece) => piece.last || ancestors.has(nameKey(piece.name)));
}

function named(pieces: { name: string; rank: Rank | "" }[], rank: Rank) {
  const hits = pieces.filter((piece) => piece.rank === rank);
  return hits.length === 1 ? hits[0]?.name ?? "" : "";
}

function piecesFor(raw: string, draft: ImportDraft | null) {
  if (draft?.preset === "doxel-progress") {
    const pair = doxelPairs(draft).find((item) => item.raw === raw);
    if (pair) return pair.room ? [pair.floor, pair.room] : [pair.floor];
  }
  return locationPieces(raw);
}

function locationRaws(draft: ImportDraft) {
  return fileNames(draft, "location");
}

function resolvePlace(draft: ImportDraft, raw: string, project: Project) {
  if (draft.preset === "doxel-progress") {
    const pair = doxelPairs(draft).find((item) => item.raw === raw);
    if (!pair) return "";
    if (project.treeFromSchedule) return matchConfirmedDoxel(pair.floor, pair.room, project);
    return matchDoxelPlace(pair.floor, pair.room, project.locations);
  }
  if (locationUnconfirmed(raw)) return "";
  return fillPlace(raw, project.locations).placeId;
}

export function fileNames(draft: ImportDraft, use: "location" | "trade" | "company") {
  if (use === "location" && draft.preset === "doxel-progress") return doxelPairs(draft).map((pair) => pair.raw);
  const index = draft.columns.findIndex((column) => column.use === use);
  if (index < 0) return [];
  const names: string[] = [];
  const seen = new Set<string>();
  for (const row of draft.rows) {
    const raw = (row[index] ?? "").trim();
    if (!raw || seen.has(raw)) continue;
    if (draft.preset === "doxel-progress" && use === "trade" && raw.toLowerCase() === "overall") continue;
    seen.add(raw);
    names.push(raw);
  }
  return names;
}

function missingNames(raws: string[], list: string[], match: (raw: string, list: string[]) => string | null) {
  return raws.filter((raw) => !match(raw, list));
}

function knownRank(name: string, locations: LocationNode[]): Rank | "" {
  const ranks = [...new Set(locations.filter((place) => nameKey(place.name) === nameKey(name)).map((place) => place.rank))];
  return ranks.length === 1 ? (ranks[0] ?? "") : "";
}

function hosts(locations: LocationNode[], name: string, rank: Rank) {
  return locations.filter((place) => place.rank === rank && nameKey(place.name) === nameKey(name));
}

function offerOf(
  name: string,
  rank: Rank | "",
  parent: { parentId: string; parentName: string; parentRank: Rank | ""; underName: string; needsParent: boolean },
  needsRank: boolean,
): PlaceOffer {
  return {
    kind: "place",
    key: `${rank || "ask"}|${parent.parentId || parent.parentName}|${parent.underName}|${nameKey(name)}`,
    name,
    rank,
    parentId: parent.parentId,
    parentName: parent.parentName,
    parentRank: parent.parentRank,
    underName: parent.underName,
    needsRank,
    needsParent: parent.needsParent,
  };
}

function remember(offers: PlaceOffer[], offer: PlaceOffer) {
  if (!offers.some((item) => item.key === offer.key)) offers.push(offer);
}

function addListName(project: Project, list: "trades" | "companies", raw: string) {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) return list === "trades" ? "Name the trade." : "Name the company.";
  if (name.length > NAME_LIMIT) return "Use a shorter name.";
  if (project[list].some((item) => item.toLowerCase() === name.toLowerCase())) return "exists";
  if (project[list].length >= LIST_LIMIT) return "This list already has 200 names.";
  project[list].push(name);
  return "added";
}

function addConfirmedPlace(project: Project, item: Extract<ConfirmedValue, { kind: "place" }>, addedIds: Map<string, string>) {
  const name = item.name.replace(/\s+/g, " ").trim();
  if (!name) return "Name the place.";
  if (name.length > NAME_LIMIT) return "Use a shorter name.";
  if (!project.ranks.includes(item.rank as Rank)) return "Choose the kind of place.";
  const rank = item.rank as Rank;
  if (project.locations.length >= PLACE_LIMIT) return "This project already has 400 places.";
  const parentId = resolveParentId(project, item, rank, addedIds);
  if (parentRank(project.ranks, rank) && !parentId) return "Choose where this place sits.";
  if (project.locations.some((place) => place.parentId === (parentId || null) && nameKey(place.name) === nameKey(name))) return "exists";
  const id = crypto.randomUUID();
  project.locations.push({ id, name, rank, parentId: parentId || null });
  addedIds.set(`${rank}|${nameKey(name)}|${parentId || ""}`, id);
  return "added";
}

function resolveParentId(project: Project, item: Extract<ConfirmedValue, { kind: "place" }>, rank: Rank, addedIds: Map<string, string>) {
  if (item.parentId && project.locations.some((place) => place.id === item.parentId)) return item.parentId;
  const above = parentRank(project.ranks, rank);
  if (!above) return "";
  let parents = project.locations.filter((place) => place.rank === above);
  if (item.parentName) parents = parents.filter((place) => nameKey(place.name) === nameKey(item.parentName));
  if (item.underName && above === "Level") {
    parents = parents.filter((place) =>
      project.locations.some((hall) => hall.id === place.parentId && hall.rank === "Hall" && nameKey(hall.name) === nameKey(item.underName)),
    );
  }
  if (parents.length === 1) return parents[0]?.id ?? "";
  const added = [...addedIds.entries()].filter(([key]) => key.startsWith(`${above}|${nameKey(item.parentName || item.underName)}|`));
  return added.length === 1 ? (added[0]?.[1] ?? "") : "";
}

function rankIndex(ranks: Rank[], rank: string) {
  const at = ranks.indexOf(rank as Rank);
  return at < 0 ? ranks.length : at;
}

function parentRank(ranks: Rank[], rank: Rank) {
  const at = ranks.indexOf(rank);
  if (at <= 0) return null;
  return ranks[at - 1] ?? null;
}

function matchList(raw: string, list: string[]) {
  const key = squash(raw);
  if (!key) return null;
  const hits = list.filter((item) => squash(item) === key);
  return hits.length === 1 ? (hits[0] ?? null) : null;
}

function squash(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function nameKey(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function alreadyOnTree(offer: PlaceOffer, project: Project) {
  if (!offer.name) return false;
  if (offer.rank === "Level" || offer.rank === "") {
    return project.locations.some((place) => place.rank === "Level" && nameKey(place.name) === nameKey(offer.name));
  }
  return false;
}
