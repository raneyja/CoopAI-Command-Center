import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { columnsFor, valueRows } from "../lib/import";
import { missingPlaces, placeGap } from "../lib/missing-values";
import { askPlaceTree } from "../lib/place-recommend";
import {
  ambiguousFileFloors,
  applyConfirmedTree,
  checkRecommendedTree,
  keepsCurrentPlaces,
  matchConfirmedPlace,
  needsConfirmPlaces,
  needsFirstSchedule,
  scheduleNames,
  type RecommendedPlace,
} from "../lib/place-setup";
import type { ImportDraft, Person, Project } from "../lib/types";
import { loadDemo } from "./load-demo";
import { addStandard, onCustomer } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-place-setup-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const sam: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };

const scheduleHeaders = [
  "Activity ID",
  "Activity name",
  "Status",
  "WBS",
  "Discipline",
  "Contractor",
  "Start",
  "Finish",
  "Actual finish",
  "Baseline finish",
  "Percent complete",
  "Total float",
  "Critical",
  "Data date",
  "Scheduled finish",
  "Planned start",
  "Planned finish",
];

const doxelHeaders = [
  "report_date",
  "trade",
  "progress_category_name",
  "floor_name",
  "zone_name",
  "quantity_installed",
  "quantity_total",
  "unit",
  "percent_complete",
  "planned_percent_complete",
  "ahead_behind_days",
];

function scheduleDraft(paths: string[], fileName = "job-schedule.xer"): ImportDraft {
  return {
    datasetName: "Primavera P6",
    preset: "p6-schedule",
    fileName,
    sheetName: "XER",
    exportDate: "2026-12-06",
    dateOrder: "mdy",
    headers: scheduleHeaders,
    rows: paths.map((location, index) => [
      `A${index + 1}`,
      `Work ${index + 1}`,
      "In progress",
      location,
      "Electrical",
      "North Co",
      "2026-12-01",
      "2026-12-10",
      "",
      "",
      "40",
      "0",
      "Yes",
      "2026-12-06",
      "2027-03-02",
      "2026-12-01",
      "2026-12-10",
    ]),
    columns: columnsFor(scheduleHeaders, null, "p6-schedule"),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

function doxelDraft(rows: [string, string][], fileName = "progress.csv"): ImportDraft {
  return {
    datasetName: "Doxel progress",
    preset: "doxel-progress",
    fileName,
    sheetName: "CSV",
    exportDate: "2026-12-06",
    dateOrder: "mdy",
    headers: doxelHeaders,
    rows: rows.map(([floor, room]) => ["06 Dec 2026", "Electrical", "Conduit", floor, room, "40", "50", "LF", "0.8", "1", "-3"]),
    columns: columnsFor(doxelHeaders, null, "doxel-progress"),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

function emptyProject(ranks: Project["ranks"] = ["Building", "Hall", "Level", "Zone"]): Project {
  return {
    id: "job",
    name: "Job",
    owner: "Ada",
    timeZone: "America/Chicago",
    structureId: "building-hall-level-zone",
    ranks,
    locations: [],
    members: [{ id: "ada", sub: ada.sub, email: ada.email, name: "Ada", role: "admin" }],
    trades: [],
    companies: [],
    questions: [],
    datasets: [],
    draft: null,
  };
}

const wingPaths = [
  "Plant",
  "Yard",
  "Level 4 / Room 9",
  "Level 5 / Room 9",
  "Level 4 / East Wing / Bay 1",
  "Level 4 / West Wing / Bay 2",
];

function wingTree(): RecommendedPlace[] {
  return [
    { id: "east", name: "East Wing", rank: "Hall", parentId: null },
    { id: "west", name: "West Wing", rank: "Hall", parentId: null },
    { id: "plant", name: "Plant", rank: "Hall", parentId: null },
    { id: "yard", name: "Yard", rank: "Level", parentId: null },
    { id: "e4", name: "Level 4", rank: "Level", parentId: "east" },
    { id: "w4", name: "Level 4", rank: "Level", parentId: "west" },
    { id: "e5", name: "Level 5", rank: "Level", parentId: "east" },
    { id: "r9e", name: "Room 9", rank: "Zone", parentId: "e4" },
    { id: "r9w", name: "Room 9", rank: "Zone", parentId: "e5" },
    { id: "bay1", name: "Bay 1", rank: "Zone", parentId: "e4" },
    { id: "bay2", name: "Bay 2", rank: "Zone", parentId: "w4" },
  ];
}

test("a recommendation uses only schedule names, keeps halls as halls, and keeps the same room on two floors", () => {
  const draft = scheduleDraft(wingPaths);
  const names = scheduleNames(draft);
  const paths = wingPaths;
  const ranks: Project["ranks"] = ["Building", "Hall", "Level", "Zone"];
  assert.equal(checkRecommendedTree(wingTree(), ranks, names, true, true, paths).ok, true);
  assert.equal(checkRecommendedTree(wingTree().filter((place) => place.name !== "Yard"), ranks, names, true, true, paths).ok, false);
  assert.equal(
    checkRecommendedTree([...wingTree(), { id: "invented", name: "Made Up Hall", rank: "Hall", parentId: null }], ranks, names, true, true, paths).ok,
    false,
  );
  assert.equal(
    checkRecommendedTree(
      wingTree().map((place) => (place.id === "east" ? { ...place, rank: "Zone", parentId: "e4" } : place)),
      ranks,
      names,
      true,
      true,
      paths,
    ).ok,
    false,
  );
  assert.equal(
    checkRecommendedTree(
      wingTree().map((place) => (place.id === "r9e" ? { ...place, parentId: "missing" } : place)),
      ranks,
      names,
      true,
      true,
      paths,
    ).ok,
    false,
  );
  assert.equal(
    checkRecommendedTree(
      wingTree().map((place) => (place.id === "r9e" ? { ...place, rank: "Hall", parentId: null } : place)),
      ranks,
      names,
      true,
      true,
      paths,
    ).ok,
    false,
  );
  assert.equal(
    checkRecommendedTree(
      [...wingTree(), { id: "loose4", name: "Level 4", rank: "Level", parentId: null }],
      ranks,
      names,
      true,
      true,
      paths,
    ).ok,
    false,
  );
  const rooms = wingTree().filter((place) => place.name === "Room 9");
  assert.equal(rooms.length, 2);
  assert.notEqual(rooms[0]?.parentId, rooms[1]?.parentId);
  assert.equal(wingTree().find((place) => place.name === "East Wing")?.rank, "Hall");
  assert.equal(wingTree().find((place) => place.name === "Yard")?.parentId, null);
});

test("a project with places already on it keeps today’s import, and a new project waits for the schedule", () => {
  const held = emptyProject();
  held.locations = [{ id: "hall", name: "Held place", rank: "Hall", parentId: null }];
  assert.equal(keepsCurrentPlaces(held), true);
  assert.equal(needsFirstSchedule(held), false);
  const fresh = emptyProject();
  assert.equal(needsFirstSchedule(fresh), true);
  fresh.draft = scheduleDraft(wingPaths);
  assert.equal(needsConfirmPlaces(fresh), true);
});

test("the model is asked once more when the first ask fails, and a missing credential stops", async () => {
  const project = emptyProject();
  project.draft = scheduleDraft(wingPaths);
  const held = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  const missing = await askPlaceTree(project);
  assert.equal(missing.needKey, true);
  assert.equal(missing.failed, true);
  process.env.OPENAI_API_KEY = "test-key";
  let calls = 0;
  const tree = wingTree();
  const fetcher: typeof fetch = async (_url, init) => {
    calls += 1;
    const body = JSON.parse(String(init?.body ?? "{}")) as { input?: { content?: string }[] };
    assert.match(body.input?.[0]?.content ?? "", /json/i);
    if (calls === 1) return new Response("no", { status: 500 });
    return new Response(
      JSON.stringify({
        output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ places: tree }) }] }],
      }),
      { status: 200 },
    );
  };
  const asked = await askPlaceTree(project, fetcher);
  assert.equal(calls, 2);
  assert.equal(asked.failed, false);
  assert.equal(asked.places.some((place) => place.name === "East Wing" && place.rank === "Hall"), true);
  if (held) process.env.OPENAI_API_KEY = held;
  else delete process.env.OPENAI_API_KEY;
});

test("a new project takes its tree from the schedule, asks which hall once, and reuses that choice", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Wing job",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const doxelFirst = await store.beginImport("production", ada, created.id, doxelDraft([["Level 4", "Room 9"]]));
  assert.equal(doxelFirst.ok, false);
  if (!doxelFirst.ok) assert.equal(doxelFirst.code, "need-schedule-first");

  const draft = scheduleDraft(wingPaths);
  assert.equal((await store.beginImport("production", ada, created.id, draft)).ok, true);
  assert.equal((await store.saveColumns("production", ada, created.id, draft.columns)).ok, true);
  const waiting = await store.projectFor("production", created.id, ada);
  assert.ok(waiting);
  assert.equal(waiting.locations.length, 0);
  assert.equal(needsConfirmPlaces(waiting), true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, false);

  await addStandard(ada, sam, created.id);
  assert.equal((await store.confirmPlaceTree("production", sam, created.id, { places: wingTree(), removeIds: [], confirmUsed: false })).ok, false);

  assert.equal((await store.savePlaceRecommend("production", ada, created.id, { asked: true, failed: false, places: wingTree() })).ok, true);
  const before = await store.projectFor("production", created.id, ada);
  assert.equal(before?.locations.length, 0);
  assert.equal((await store.confirmPlaceTree("production", ada, created.id, { places: wingTree(), removeIds: [], confirmUsed: false })).ok, true);
  const confirmed = await store.projectFor("production", created.id, ada);
  assert.ok(confirmed?.draft);
  assert.equal(confirmed.treeFromSchedule, true);
  assert.equal(confirmed.locations.some((place) => place.name === "East Wing" && place.rank === "Hall"), true);
  assert.equal(confirmed.locations.filter((place) => place.name === "Room 9").length, 2);
  assert.equal(confirmed.locations.find((place) => place.name === "Yard")?.parentId, null);

  const asks = ambiguousFileFloors(confirmed.draft, confirmed);
  assert.equal(asks.some((ask) => ask.floor === "Level 4"), true);
  const unmatched = valueRows(confirmed.draft, confirmed, null, "places").find((row) => row.raw === "Level 4 / Room 9");
  assert.equal(unmatched?.resolved, "");
  assert.notEqual(placeGap("Level 4 / Room 9", confirmed, confirmed.draft), "");
  assert.equal(missingPlaces(confirmed.draft, confirmed).some((offer) => offer.name === "Level 4"), false);
  assert.equal(matchConfirmedPlace("Level 4 / East Wing / Bay 1", confirmed.draft, confirmed) !== "", true);

  const east = confirmed.locations.find((place) => place.name === "East Wing");
  assert.ok(east);
  assert.equal((await store.saveFloorHall("production", sam, created.id, "Level 4", east.id)).ok, false);
  assert.equal((await store.saveFloorHall("production", ada, created.id, "Level 4", east.id)).ok, true);
  const afterHall = await store.projectFor("production", created.id, ada);
  assert.ok(afterHall?.draft);
  assert.equal(ambiguousFileFloors(afterHall.draft, afterHall).some((ask) => ask.floor === "Level 4"), false);
  const eastFloor = afterHall.locations.find((place) => place.name === "Level 4" && place.parentId === east.id);
  const room = afterHall.locations.find((place) => place.name === "Room 9" && place.parentId === eastFloor?.id);
  assert.equal(valueRows(afterHall.draft, afterHall, null, "places").find((row) => row.raw === "Level 4 / Room 9")?.resolved, room?.id);
  assert.equal((await store.acceptImport("production", ada, created.id, { oneTrade: true })).ok, true);

  const doxel = doxelDraft([["Level 4", "Room 9"], ["Level 5", "Room 9"]]);
  assert.equal((await store.beginImport("production", ada, created.id, doxel)).ok, true);
  const doxelOpen = await store.projectFor("production", created.id, ada);
  assert.ok(doxelOpen?.draft);
  assert.equal(ambiguousFileFloors(doxelOpen.draft, doxelOpen).some((ask) => ask.floor === "Level 4"), true);
  assert.equal((await store.saveFloorHall("production", ada, created.id, "Level 4", east.id)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id, { oneTrade: true })).ok, true);

  const doxelAgain = doxelDraft([["Level 4", "Bay 1"]], "progress-later.csv");
  doxelAgain.exportDate = "2026-12-13";
  assert.equal((await store.beginImport("production", ada, created.id, doxelAgain)).ok, true);
  const reused = await store.projectFor("production", created.id, ada);
  assert.ok(reused?.draft);
  assert.equal(ambiguousFileFloors(reused.draft, reused).length, 0);
  assert.equal((await store.acceptImport("production", ada, created.id, { oneTrade: true })).ok, true);

  const later = scheduleDraft([...wingPaths, "Level 5 / Room 12"], "job-schedule-later.xer");
  later.exportDate = "2026-12-13";
  assert.equal((await store.beginImport("production", ada, created.id, later)).ok, true);
  const laterOpen = await store.projectFor("production", created.id, ada);
  assert.ok(laterOpen);
  assert.equal(needsConfirmPlaces(laterOpen), true);
  const kept = laterOpen.locations.map((place) => place.id).sort();
  const laterTree = [
    ...wingTree(),
    { id: "r12", name: "Room 12", rank: "Zone" as const, parentId: "e5" },
  ];
  assert.equal((await store.savePlaceRecommend("production", ada, created.id, { asked: true, failed: false, places: laterTree })).ok, true);
  const still = await store.projectFor("production", created.id, ada);
  assert.deepEqual(still?.locations.map((place) => place.id).sort(), kept);
  assert.equal(still?.locations.some((place) => place.name === "Room 12"), false);
  assert.equal((await store.confirmPlaceTree("production", ada, created.id, { places: laterTree, removeIds: [], confirmUsed: false })).ok, true);
  const grown = await store.projectFor("production", created.id, ada);
  assert.equal(grown?.locations.some((place) => place.name === "Room 12"), true);
  assert.equal(grown?.locations.some((place) => place.name === "Yard"), true);
});

test("a second project with different names gets the same tree rules", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Court job",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const paths = ["Boiler", "Deck 2 / Suite 8", "Deck 3 / Suite 8", "Deck 2 / North Court / Glass 1", "Deck 2 / South Court / Glass 2"];
  const tree: RecommendedPlace[] = [
    { id: "n", name: "North Court", rank: "Hall", parentId: null },
    { id: "s", name: "South Court", rank: "Hall", parentId: null },
    { id: "b", name: "Boiler", rank: "Hall", parentId: null },
    { id: "n2", name: "Deck 2", rank: "Level", parentId: "n" },
    { id: "s2", name: "Deck 2", rank: "Level", parentId: "s" },
    { id: "n3", name: "Deck 3", rank: "Level", parentId: "n" },
    { id: "a", name: "Suite 8", rank: "Zone", parentId: "n2" },
    { id: "c", name: "Suite 8", rank: "Zone", parentId: "n3" },
    { id: "g1", name: "Glass 1", rank: "Zone", parentId: "n2" },
    { id: "g2", name: "Glass 2", rank: "Zone", parentId: "s2" },
  ];
  const draft = scheduleDraft(paths, "court.xer");
  assert.equal(checkRecommendedTree(tree, ["Building", "Hall", "Level", "Zone"], scheduleNames(draft), true, true, paths).ok, true);
  assert.equal((await store.beginImport("production", ada, created.id, draft)).ok, true);
  assert.equal((await store.confirmPlaceTree("production", ada, created.id, { places: tree, removeIds: [], confirmUsed: false })).ok, true);
  const project = await store.projectFor("production", created.id, ada);
  assert.ok(project?.draft);
  assert.equal(project.locations.filter((place) => place.name === "Suite 8").length, 2);
  assert.equal(ambiguousFileFloors(project.draft, project).some((ask) => ask.floor === "Deck 2"), true);
  const north = project.locations.find((place) => place.name === "North Court");
  assert.ok(north);
  assert.equal((await store.saveFloorHall("production", ada, created.id, "Deck 2", north.id)).ok, true);
  const matched = await store.projectFor("production", created.id, ada);
  assert.ok(matched?.draft);
  assert.equal(valueRows(matched.draft, matched, null, "places").find((row) => row.raw === "Deck 2 / Suite 8")?.resolved !== "", true);
});

test("the current demo project still imports and keeps its places", async () => {
  const project = await loadDemo();
  assert.equal(project.treeFromSchedule, undefined);
  assert.equal(keepsCurrentPlaces(project), true);
  assert.equal(project.locations.some((place) => place.name === "Hall A"), true);
  assert.equal(project.datasets.some((dataset) => dataset.preset === "p6-schedule"), true);
  assert.equal(project.datasets.some((dataset) => dataset.preset === "doxel-progress"), true);
  const store = await import("../lib/store");
  const punch = project.datasets.find((dataset) => dataset.preset === "procore-punch");
  assert.ok(punch);
  const before = project.locations.map((place) => `${place.rank}:${place.name}:${place.parentId}`).sort();
  const file = scheduleDraft(["Floor 1 / Hall A / HA-L1-N"], "demo-again.xer");
  file.datasetName = "Primavera P6";
  const started = await store.beginImport("production", { sub: "user:ada", email: "ada@example.com", name: "Ada" }, project.id, file);
  assert.equal(started.ok, true);
  const again = await store.projectFor("production", project.id, { sub: "user:ada", email: "ada@example.com", name: "Ada" });
  assert.ok(again);
  assert.equal(needsConfirmPlaces(again), false);
  assert.deepEqual(again.locations.map((place) => `${place.rank}:${place.name}:${place.parentId}`).sort(), before);
});

test("an admin can drop a recommended place, and confirm still uses a schedule name", () => {
  const project = emptyProject();
  project.draft = scheduleDraft(wingPaths);
  const edited = wingTree().filter((place) => place.name !== "Yard");
  assert.equal(applyConfirmedTree(project, edited, [], false).ok, true);
  assert.equal(project.locations.some((place) => place.name === "Yard"), false);
  const renamed = emptyProject();
  renamed.draft = scheduleDraft(wingPaths);
  const bad = wingTree().map((place) => (place.id === "yard" ? { ...place, name: "Invented yard" } : place));
  assert.equal(applyConfirmedTree(renamed, bad, [], false).ok, false);
});
