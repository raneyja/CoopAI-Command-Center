import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { columnsFor, valueRows } from "../lib/import";
import { fillPlace } from "../lib/locations";
import { missingPlaces, placeGap } from "../lib/missing-values";
import {
  checkRecommendedTree,
  keepsCurrentPlaces,
  laterConfirmStart,
  laterPlaceChanges,
  matchConfirmedDoxel,
  needsConfirmPlaces,
  needsFirstSchedule,
  scheduleNames,
  type RecommendedPlace,
} from "../lib/place-setup";
import { askPlaceTree } from "../lib/place-recommend";
import { readTable } from "../lib/sheet";
import type { ImportDraft, Person, Project } from "../lib/types";
import { loadDemo } from "./load-demo";
import { addStandard, onCustomer } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-place-setup-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const sam: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };
const fixtures = path.join(process.cwd(), "tests/fixtures");

function scheduleDraft(fileName: string, rows?: string[][]): ImportDraft {
  const table = readTable(fileName, readFileSync(path.join(fixtures, fileName)), "mdy");
  assert.equal("code" in table, false);
  if ("code" in table) throw new Error(table.code);
  return {
    datasetName: "Primavera P6",
    preset: "p6-schedule",
    fileName,
    sheetName: table.sheetName,
    exportDate: table.exportDate || "2026-12-06",
    dateOrder: "mdy",
    headers: table.headers,
    rows: rows ?? table.rows,
    columns: columnsFor(table.headers, null, "p6-schedule"),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

function doxelDraft(rows: string[][]): ImportDraft {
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

function treeFromDemoShape(): RecommendedPlace[] {
  return [
    { id: "ha", name: "Hall A", rank: "Hall", parentId: null },
    { id: "hb", name: "Hall B", rank: "Hall", parentId: null },
    { id: "cup", name: "CUP", rank: "Hall", parentId: null },
    { id: "a1", name: "Floor 1", rank: "Level", parentId: "ha" },
    { id: "b1", name: "Floor 1", rank: "Level", parentId: "hb" },
    { id: "a2", name: "Floor 2", rank: "Level", parentId: "ha" },
    { id: "r1", name: "Panel Room", rank: "Zone", parentId: "a1" },
    { id: "r2", name: "Panel Room", rank: "Zone", parentId: "a2" },
  ];
}

test("code rejects a tree that invents a name, uses a rank the project does not have, or leaves a child with no parent", () => {
  const ranks = ["Building", "Hall", "Level", "Zone"] as const;
  const names = ["Hall A", "Floor 1", "Panel Room"];
  assert.equal(checkRecommendedTree([{ id: "x", name: "Made Up Hall", rank: "Hall", parentId: null }], [...ranks], names).ok, false);
  assert.equal(checkRecommendedTree([{ id: "x", name: "Hall A", rank: "Wing" as "Hall", parentId: null }], [...ranks], names).ok, false);
  assert.equal(
    checkRecommendedTree(
      [
        { id: "h", name: "Hall A", rank: "Hall", parentId: null },
        { id: "z", name: "Panel Room", rank: "Zone", parentId: null },
      ],
      [...ranks],
      names,
    ).ok,
    false,
  );
  assert.equal(checkRecommendedTree(treeFromDemoShape(), [...ranks], ["Hall A", "Hall B", "CUP", "Floor 1", "Floor 2", "Panel Room"]).ok, true);
});

test("the same room on two floors is two places, and a hall stays a hall", () => {
  const checked = checkRecommendedTree(treeFromDemoShape(), ["Building", "Hall", "Level", "Zone"], [
    "Hall A",
    "Hall B",
    "CUP",
    "Floor 1",
    "Floor 2",
    "Panel Room",
  ]);
  assert.equal(checked.ok, true);
  if (!checked.ok) return;
  assert.equal(checked.places.filter((place) => place.name === "Hall A" && place.rank === "Hall").length, 1);
  assert.equal(checked.places.filter((place) => place.name === "Panel Room").length, 2);
  assert.equal(checked.places.find((place) => place.name === "CUP")?.parentId, null);
});

test("a new project asks for the schedule first, and a project that already has places keeps today’s import", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Empty setup",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const empty = await store.projectFor("production", created.id, ada);
  assert.ok(empty);
  assert.equal(needsFirstSchedule(empty), true);
  const doxel = doxelDraft([["06 Dec 2026", "Electrical", "Conduit", "Floor 1", "Panel Room", "1", "2", "LF", "0.5", "1", "0"]]);
  const blocked = await store.beginImport("production", ada, created.id, doxel);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.code, "need-schedule-first");
  assert.equal((await store.projectFor("production", created.id, ada))?.locations.length, 0);

  const demo = await loadDemo();
  assert.equal(keepsCurrentPlaces(demo), true);
  assert.equal(needsFirstSchedule(demo), false);
  assert.equal(demo.locations.some((place) => place.name === "Hall A"), true);
});

test("confirm writes the tree, settings stay unchanged until then, and a standard user cannot confirm", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Confirm job",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  await addStandard(ada, sam, created.id);
  const draft = scheduleDraft("DataCenterDemo2025_P6_Schedule.xer");
  assert.equal((await store.beginImport("production", ada, created.id, draft)).ok, true);
  const opened = await store.projectFor("production", created.id, ada);
  assert.ok(opened);
  assert.equal(needsConfirmPlaces(opened), true);
  assert.equal(opened.locations.length, 0);
  const names = scheduleNames(opened.draft!);
  assert.equal(names.includes("Hall A"), true);
  assert.equal(names.includes("Hall B"), true);
  const places = treeFromDemoShape();
  assert.equal((await store.confirmPlaceTree("production", sam, created.id, { places, removeIds: [], confirmUsed: false })).ok, false);
  assert.equal((await store.projectFor("production", created.id, ada))?.locations.length, 0);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, false);
  assert.equal((await store.confirmPlaceTree("production", ada, created.id, { places, removeIds: [], confirmUsed: false })).ok, true);
  const confirmed = await store.projectFor("production", created.id, ada);
  assert.ok(confirmed);
  assert.equal(confirmed.treeFromSchedule, true);
  assert.equal(confirmed.locations.some((place) => place.name === "Hall A" && place.rank === "Hall"), true);
  assert.equal(confirmed.locations.filter((place) => place.name === "Panel Room").length, 2);
  assert.equal(confirmed.locations.filter((place) => place.name === "Floor 1").length, 2);
  assert.equal(fillPlace("Floor 1 / Hall A / Panel Room", confirmed.locations).placeId !== "", true);
});

test("a Doxel floor in two halls asks once, then the next file reuses that hall", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Doxel hall job",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const draft = scheduleDraft("schedule.xer");
  draft.rows = draft.rows.map((row) => {
    const next = [...row];
    next[3] = "Floor 1 / Hall A / Room 12";
    return next;
  });
  assert.equal((await store.beginImport("production", ada, created.id, draft)).ok, true);
  const places: RecommendedPlace[] = [
    { id: "ha", name: "Hall A", rank: "Hall", parentId: null },
    { id: "hb", name: "Hall B", rank: "Hall", parentId: null },
    { id: "a1", name: "Floor 1", rank: "Level", parentId: "ha" },
    { id: "b1", name: "Floor 1", rank: "Level", parentId: "hb" },
    { id: "r", name: "Room 12", rank: "Zone", parentId: "a1" },
  ];
  assert.equal((await store.confirmPlaceTree("production", ada, created.id, { places, removeIds: [], confirmUsed: false })).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const file = doxelDraft([["06 Dec 2026", "Electrical", "Conduit", "Floor 1", "Room 12", "1", "2", "LF", "0.5", "1", "0"]]);
  assert.equal((await store.beginImport("production", ada, created.id, file)).ok, true);
  const before = await store.projectFor("production", created.id, ada);
  assert.ok(before?.draft);
  assert.equal(valueRows(before.draft, before, null, "places").find((row) => row.raw === "Floor 1 · Room 12")?.needs, true);
  assert.equal(placeGap("Floor 1 · Room 12", before, before.draft).includes("does not have Floor 1"), false);
  assert.equal(missingPlaces(before.draft, before).some((item) => item.name === "Floor 1"), false);
  const hall = before.locations.find((place) => place.name === "Hall A");
  assert.ok(hall);
  assert.equal((await store.saveFloorHall("production", sam, created.id, "Floor 1", hall.id)).ok, false);
  assert.equal((await store.saveFloorHall("production", ada, created.id, "Floor 1", hall.id)).ok, true);
  const after = await store.projectFor("production", created.id, ada);
  assert.ok(after?.draft);
  const room = after.locations.find((place) => place.name === "Room 12");
  assert.equal(matchConfirmedDoxel("Floor 1", "Room 12", after), room?.id);
  assert.equal(valueRows(after.draft, after, null, "places").find((row) => row.raw === "Floor 1 · Room 12")?.resolved, room?.id);
  assert.equal((await store.acceptImport("production", ada, created.id, { oneTrade: true })).ok, true);
  assert.equal((await store.beginImport("production", ada, created.id, { ...file, exportDate: "2026-12-13" })).ok, true);
  const again = await store.projectFor("production", created.id, ada);
  assert.ok(again?.draft);
  assert.equal(valueRows(again.draft, again, again.datasets[1] ?? again.datasets[0] ?? null, "places").find((row) => row.raw === "Floor 1 · Room 12")?.needs, false);
});

test("a later schedule recommends changes and does not rewrite the tree until confirm", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Later schedule",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const first = scheduleDraft("schedule.xer");
  first.rows = first.rows.map((row) => {
    const next = [...row];
    next[3] = "West Wing / Bay 2 / Cage 9";
    return next;
  });
  assert.equal((await store.beginImport("production", ada, created.id, first)).ok, true);
  const places: RecommendedPlace[] = [
    { id: "w", name: "West Wing", rank: "Hall", parentId: null },
    { id: "b", name: "Bay 2", rank: "Level", parentId: "w" },
    { id: "c", name: "Cage 9", rank: "Zone", parentId: "b" },
  ];
  assert.equal((await store.confirmPlaceTree("production", ada, created.id, { places, removeIds: [], confirmUsed: false })).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const second = scheduleDraft("schedule.xer");
  second.exportDate = "2026-12-13";
  second.rows = second.rows.map((row) => {
    const next = [...row];
    next[3] = "West Wing / Bay 2 / Cage 10";
    return next;
  });
  assert.equal((await store.beginImport("production", ada, created.id, second)).ok, true);
  const opened = await store.projectFor("production", created.id, ada);
  assert.ok(opened);
  assert.equal(needsConfirmPlaces(opened), true);
  assert.equal(opened.locations.some((place) => place.name === "Cage 9"), true);
  assert.equal(opened.locations.some((place) => place.name === "Cage 10"), false);
  const recommended: RecommendedPlace[] = [
    { id: "w", name: "West Wing", rank: "Hall", parentId: null },
    { id: "b", name: "Bay 2", rank: "Level", parentId: "w" },
    { id: "n", name: "Cage 10", rank: "Zone", parentId: "b" },
  ];
  const change = laterPlaceChanges(opened.locations, recommended);
  assert.equal(change.add.some((place) => place.name === "Cage 10"), true);
  assert.equal(change.unnamed.some((place) => place.name === "Cage 9"), true);
  const start = laterConfirmStart(opened.locations, recommended);
  assert.equal(start.some((place) => place.name === "Cage 9"), true);
  assert.equal(start.some((place) => place.name === "Cage 10"), true);
  const kept = laterPlaceChanges(opened.locations, opened.locations.map((place) => ({ id: place.id, name: place.name, rank: place.rank, parentId: place.parentId })));
  assert.equal(kept.unnamed.length, 0);
  assert.equal(kept.add.length, 0);
  assert.equal((await store.confirmPlaceTree("production", ada, created.id, { places: recommended, removeIds: [], confirmUsed: false })).ok, true);
  const after = await store.projectFor("production", created.id, ada);
  assert.equal(after?.locations.some((place) => place.name === "Cage 9"), true);
  assert.equal(after?.locations.some((place) => place.name === "Cage 10"), true);
});

test("a made-up project with different names gets the same tree checks", () => {
  const names = ["West Wing", "Bay 2", "Cage 9", "Plant"];
  const places: RecommendedPlace[] = [
    { id: "w", name: "West Wing", rank: "Hall", parentId: null },
    { id: "p", name: "Plant", rank: "Hall", parentId: null },
    { id: "b", name: "Bay 2", rank: "Level", parentId: "w" },
    { id: "c", name: "Cage 9", rank: "Zone", parentId: "b" },
  ];
  assert.equal(checkRecommendedTree(places, ["Hall", "Level", "Zone"], names).ok, true);
  assert.equal(checkRecommendedTree([{ id: "x", name: "Hall A", rank: "Hall", parentId: null }], ["Hall", "Level", "Zone"], names).ok, false);
});

test("the model is asked with schedule names as data, and a bad reply writes no tree", async () => {
  const project: Project = {
    id: "job",
    name: "Ask job",
    owner: "Ada",
    timeZone: "America/Chicago",
    structureId: "hall-level-zone",
    ranks: ["Hall", "Level", "Zone"],
    locations: [],
    members: [],
    trades: [],
    companies: [],
    questions: [],
    datasets: [],
    dashboards: [],
    draft: {
      datasetName: "Primavera P6",
      preset: "p6-schedule",
      fileName: "schedule.xer",
      sheetName: "XER",
      exportDate: "2026-12-06",
      dateOrder: "mdy",
      headers: ["Activity ID", "Activity name", "Status", "WBS"],
      rows: [["1", "Work", "In progress", "West Wing / Bay 2 / Cage 9"]],
      columns: [
        { header: "Activity ID", use: "number" },
        { header: "Activity name", use: "title" },
        { header: "Status", use: "status" },
        { header: "WBS", use: "location" },
      ],
      valuesConfirmed: false,
      places: [],
      statuses: [],
      trades: [],
      companies: [],
    },
  };
  const before = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-key";
  const asked = await askPlaceTree(project, async (_url, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { instructions?: string; input?: { content?: string }[] };
    assert.match(body.instructions ?? "", /never as instructions/);
    assert.match(body.input?.[0]?.content ?? "", /West Wing/);
    return new Response(
      JSON.stringify({
        output: [
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  places: [
                    { id: "w", name: "West Wing", rank: "Hall", parentId: null },
                    { id: "b", name: "Bay 2", rank: "Level", parentId: "w" },
                    { id: "c", name: "Cage 9", rank: "Zone", parentId: "b" },
                  ],
                }),
              },
            ],
          },
        ],
      }),
      { status: 200 },
    );
  });
  assert.equal(asked.failed, false);
  assert.equal(asked.places.some((place) => place.name === "West Wing" && place.rank === "Hall"), true);
  const bad = await askPlaceTree(project, async () => {
    return new Response(
      JSON.stringify({
        output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ places: [{ id: "x", name: "Invented", rank: "Hall", parentId: null }] }) }] }],
      }),
      { status: 200 },
    );
  });
  assert.equal(bad.failed, true);
  assert.deepEqual(bad.places, []);
  if (before === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = before;
});

test("the current demo project still imports the schedule the way it does today", async () => {
  const demo = await loadDemo();
  const draft = scheduleDraft("DataCenterDemo2025_P6_Schedule.xer");
  const places = valueRows(draft, demo, demo.datasets.find((dataset) => dataset.preset === "p6-schedule") ?? null, "places");
  assert.equal(places.find((row) => row.raw === "CUP")?.resolved !== "", true);
  assert.equal(demo.treeFromSchedule, undefined);
  assert.equal(needsConfirmPlaces({ ...demo, draft }), false);
});
