import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { missingDoxelPlaces } from "../lib/doxel-places";
import { columnsFor, reviewImport, valueRows } from "../lib/import";
import type { ImportDraft, Person, Project } from "../lib/types";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-doxel-places-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

const headers = [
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

function draft(rows: string[][]): ImportDraft {
  return {
    datasetName: "Doxel progress",
    preset: "doxel-progress",
    fileName: "historical-progress.csv",
    sheetName: "CSV",
    exportDate: "2026-12-06",
    dateOrder: "mdy",
    headers,
    rows,
    columns: columnsFor(headers, null, "doxel-progress"),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

function project(locations: Project["locations"]): Project {
  return {
    id: "job",
    name: "Progress Job",
    owner: "Ada",
    timeZone: "America/Chicago",
    structureId: "level-zone",
    ranks: ["Level", "Zone"],
    locations,
    members: [],
    trades: ["Electrical"],
    companies: [],
    questions: [],
    datasets: [],
    draft: null,
  };
}

const rows = [
  ["06 Dec 2026", "Electrical", "Conduit", "Floor 2", "LVL 2 SE MECH RM", "40", "50", "LF", "0.8", "1", "-3"],
  ["06 Dec 2026", "Electrical", "Conduit", "Floor 1", "LVL 1SE STORAGE", "10", "20", "LF", "0.5", "1", "-1"],
  ["06 Dec 2026", "Electrical", "Conduit", "Floor 1", "LVL 2 SE MECH RM", "4", "10", "LF", "0.4", "1", "-1"],
  ["06 Dec 2026", "Electrical", "All", "Floor 2", "All", "40", "50", "LF", "0.8", "1", "-3"],
];

test("a Doxel row matches the room under its floor, and a floor with no room matches the floor", () => {
  const locations = [
    { id: "f1", name: "Floor 1", rank: "Level" as const, parentId: null },
    { id: "f2", name: "Floor 2", rank: "Level" as const, parentId: null },
    { id: "r2", name: "LVL 2 SE MECH RM", rank: "Zone" as const, parentId: "f2" },
    { id: "s1", name: "LVL 1SE STORAGE", rank: "Zone" as const, parentId: "f1" },
  ];
  const file = draft(rows);
  const places = valueRows(file, project(locations), null, "places");
  assert.equal(places.find((row) => row.raw === "Floor 2 · LVL 2 SE MECH RM")?.resolved, "r2");
  assert.equal(places.find((row) => row.raw === "Floor 1 · LVL 1SE STORAGE")?.resolved, "s1");
  assert.equal(places.find((row) => row.raw === "Floor 2")?.resolved, "f2");
  assert.equal(places.find((row) => row.raw === "Floor 1 · LVL 2 SE MECH RM")?.needs, true);
  const review = reviewImport(project(locations), file, null);
  assert.equal(review.records.find((record) => record.zoneRaw === "LVL 1SE STORAGE")?.placeId, "s1");
  assert.equal(review.records.find((record) => record.floorRaw === "Floor 2" && record.zoneRaw === "All")?.placeId, "f2");
});

test("Add missing places keeps the floor on the row, including a room name that sits on two floors", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Doxel places",
    structureId: "level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Floor 1", rank: "Level", parentId: "" })).ok, true);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Floor 2", rank: "Level", parentId: "" })).ok, true);
  const file = draft(rows);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, file)).ok, true);
  const before = await store.projectFor("production", created.id, ada);
  assert.ok(before);
  const missing = missingDoxelPlaces(file, before);
  assert.deepEqual(
    missing.map((item) => `${item.room} under ${item.floor}`),
    ["LVL 1SE STORAGE under Floor 1", "LVL 2 SE MECH RM under Floor 1", "LVL 2 SE MECH RM under Floor 2"],
  );
  assert.equal((await store.addMissingDoxelPlaces("production", ada, created.id)).ok, true);
  const after = await store.projectFor("production", created.id, ada);
  assert.ok(after?.draft);
  const storage = after.locations.find((place) => place.name === "LVL 1SE STORAGE");
  const floor1 = after.locations.find((place) => place.name === "Floor 1");
  const floor2 = after.locations.find((place) => place.name === "Floor 2");
  const roomOnFloor1 = after.locations.find((place) => place.name === "LVL 2 SE MECH RM" && place.parentId === floor1?.id);
  const roomOnFloor2 = after.locations.find((place) => place.name === "LVL 2 SE MECH RM" && place.parentId === floor2?.id);
  assert.equal(storage?.name, "LVL 1SE STORAGE");
  assert.ok(roomOnFloor1);
  assert.ok(roomOnFloor2);
  assert.notEqual(roomOnFloor1.id, roomOnFloor2.id);
  const places = valueRows(after.draft, after, null, "places");
  assert.equal(places.find((row) => row.raw === "Floor 1 · LVL 1SE STORAGE")?.resolved, storage?.id);
  assert.equal(places.find((row) => row.raw === "Floor 1 · LVL 2 SE MECH RM")?.resolved, roomOnFloor1.id);
  assert.equal(places.find((row) => row.raw === "Floor 2 · LVL 2 SE MECH RM")?.resolved, roomOnFloor2.id);
  assert.equal((await store.acceptImport("production", ada, created.id, { oneTrade: true })).ok, true);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, draft(rows))).ok, true);
  const again = await store.projectFor("production", created.id, ada);
  const saved = again?.datasets.find((dataset) => dataset.name === "Doxel progress") ?? null;
  assert.ok(again?.draft);
  const next = valueRows(again.draft, again, saved, "places");
  assert.equal(next.find((row) => row.raw === "Floor 1 · LVL 1SE STORAGE")?.resolved, storage?.id);
  assert.equal(next.find((row) => row.raw === "Floor 2 · LVL 2 SE MECH RM")?.resolved, roomOnFloor2.id);
});

test("a pair stays unmatched when its floor is not on the project", async () => {
  const locations = [{ id: "f1", name: "Floor 1", rank: "Level" as const, parentId: null }];
  const file = draft([["06 Dec 2026", "Electrical", "Conduit", "Underground", "EXT NE", "4", "10", "LF", "0.4", "1", "-1"]]);
  const places = valueRows(file, project(locations), null, "places");
  assert.equal(places.find((row) => row.raw === "Underground · EXT NE")?.needs, true);
  assert.deepEqual(missingDoxelPlaces(file, project(locations)), []);
  const { missingPlaces } = await import("../lib/missing-values");
  const offered = missingPlaces(file, project(locations));
  assert.equal(offered.some((item) => item.name === "Underground"), true);
  assert.equal(offered.some((item) => item.name === "EXT NE"), true);
});
