import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { valueRows } from "../lib/import";
import { comparePlaceNames, finishedPlaceId, placesUnder } from "../lib/locations";
import { missingSchedulePlaces } from "../lib/schedule-places";
import type { ImportDraft, LocationNode, Person, Project } from "../lib/types";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-value-match-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

test("match names sort by letters, then by number", () => {
  const names = ["Floor 10", "Room 10", "2", "Floor 2", "129", "Room 2", "10", "alpha", "Beta"];
  assert.deepEqual([...names].sort(comparePlaceNames), ["2", "10", "129", "alpha", "Beta", "Floor 2", "Floor 10", "Room 2", "Room 10"]);
  assert.deepEqual(["Trade 10", "Trade 2"].sort(comparePlaceNames), ["Trade 2", "Trade 10"]);
  assert.deepEqual(["Company 10", "Company 2"].sort(comparePlaceNames), ["Company 2", "Company 10"]);
  const floors: LocationNode[] = [
    { id: "h", name: "Hall", rank: "Hall", parentId: null },
    { id: "f10", name: "Floor 10", rank: "Level", parentId: "h" },
    { id: "f2", name: "Floor 2", rank: "Level", parentId: "h" },
    { id: "f1", name: "Floor 1", rank: "Level", parentId: "h" },
  ];
  assert.deepEqual(
    placesUnder(floors, "Level", "h").map((place) => place.name),
    ["Floor 1", "Floor 2", "Floor 10"],
  );
});

test("a building, hall, or floor is not a finished match when the file names a deeper place", () => {
  const places: LocationNode[] = [
    { id: "b", name: "North Building", rank: "Building", parentId: null },
    { id: "h", name: "East Hall", rank: "Hall", parentId: "b" },
    { id: "l", name: "Level 4", rank: "Level", parentId: "h" },
    { id: "r", name: "Room 12", rank: "Zone", parentId: "l" },
  ];
  const ranks = ["Building", "Hall", "Level", "Zone"] as const;
  const raw = "Level 4 / East Hall / Room 12";
  assert.equal(finishedPlaceId(raw, "b", places, [...ranks]), "");
  assert.equal(finishedPlaceId(raw, "h", places, [...ranks]), "");
  assert.equal(finishedPlaceId(raw, "l", places, [...ranks]), "");
  assert.equal(finishedPlaceId(raw, "r", places, [...ranks]), "r");
  assert.equal(finishedPlaceId("North Building", "b", places, [...ranks]), "b");
});

test("Review import leaves a building choice unmatched and matches the room", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Match job",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "North Building", rank: "Building", parentId: "" })).ok, true);
  const building = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "North Building");
  assert.ok(building);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "East Hall", rank: "Hall", parentId: building.id })).ok, true);
  const hall = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "East Hall");
  assert.ok(hall);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Level 4", rank: "Level", parentId: hall.id })).ok, true);
  const level = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "Level 4");
  assert.ok(level);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Room 12", rank: "Zone", parentId: level.id })).ok, true);
  const room = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "Room 12");
  assert.ok(room);
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "Trade 10")).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "Trade 2")).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "companies", "Company 10")).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "companies", "Company 2")).ok, true);
  const raw = "Level 4 / Room 99";
  assert.equal(
    (
      await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, {
        datasetName: "Punch",
        preset: "procore-punch",
        fileName: "punch.csv",
        sheetName: "CSV",
        exportDate: "2026-12-15",
        dateOrder: "mdy",
        headers: ["#", "Status", "Location", "Trade", "Company"],
        rows: [
          ["1", "Open", raw, "Trade 2", "Company 2"],
          ["2", "Open", "Level 4 / Room 12", "Trade 10", "Company 10"],
        ],
        columns: [
          { header: "#", use: "number" },
          { header: "Status", use: "status" },
          { header: "Location", use: "location" },
          { header: "Trade", use: "trade" },
          { header: "Company", use: "company" },
        ],
        valuesConfirmed: false,
        places: [],
        statuses: [],
        trades: [],
        companies: [],
      })
    ).ok,
    true,
  );
  const opened = await store.projectFor("production", created.id, ada);
  assert.ok(opened?.draft);
  const before = valueRows(opened.draft, opened, null, "places");
  assert.equal(before.find((row) => row.raw === raw)?.needs, true);
  assert.equal(before.find((row) => row.raw === "Level 4 / Room 12")?.resolved, room.id);
  assert.equal(before[0]?.raw, raw);

  assert.equal((await store.saveMatchRecord("production", ada, created.id, "places", raw, building.id)).ok, false);
  const still = await store.projectFor("production", created.id, ada);
  assert.ok(still?.draft);
  assert.equal(valueRows(still.draft, still, null, "places").find((row) => row.raw === raw)?.needs, true);
  assert.equal(valueRows(still.draft, still, null, "places")[0]?.raw, raw);

  assert.equal(
    (
      await store.saveValues("production", ada, created.id, {
        places: [
          { raw, to: building.id },
          { raw: "Level 4 / Room 12", to: room.id },
        ],
        statuses: [{ raw: "Open", to: "open" }],
        trades: [
          { raw: "Trade 2", to: "Trade 2" },
          { raw: "Trade 10", to: "Trade 10" },
        ],
        companies: [
          { raw: "Company 2", to: "Company 2" },
          { raw: "Company 10", to: "Company 10" },
        ],
      })
    ).ok,
    true,
  );
  const buildingOnly = await store.projectFor("production", created.id, ada);
  assert.ok(buildingOnly?.draft);
  assert.equal(buildingOnly.draft.places.some((choice) => choice.raw === raw), false);
  assert.equal(valueRows(buildingOnly.draft, buildingOnly, null, "places").find((row) => row.raw === "Level 4 / Room 12")?.resolved, room.id);

  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, buildingOnly.draft)).ok, true);
  assert.equal(
    (
      await store.saveValues("production", ada, created.id, {
        places: [
          { raw, to: room.id },
          { raw: "Level 4 / Room 12", to: room.id },
        ],
        statuses: [{ raw: "Open", to: "open" }],
        trades: [
          { raw: "Trade 2", to: "Trade 2" },
          { raw: "Trade 10", to: "Trade 10" },
        ],
        companies: [
          { raw: "Company 2", to: "Company 2" },
          { raw: "Company 10", to: "Company 10" },
        ],
      })
    ).ok,
    true,
  );
  const matched = await store.projectFor("production", created.id, ada);
  assert.ok(matched?.draft);
  assert.equal(matched.draft.places.find((choice) => choice.raw === raw)?.to, room.id);
  assert.equal(valueRows(matched.draft, matched, null, "places").find((row) => row.raw === raw)?.needs, false);
  assert.equal(valueRows(matched.draft, matched, null, "places").find((row) => row.raw === "Level 4 / Room 12")?.resolved, room.id);
});

test("a second hall with the same name does not block a missing room under the named hall", () => {
  const locations: LocationNode[] = [
    { id: "b1", name: "North Building", rank: "Building", parentId: null },
    { id: "b2", name: "South Building", rank: "Building", parentId: null },
    { id: "e1", name: "East Hall", rank: "Hall", parentId: "b1" },
    { id: "e2", name: "East Hall", rank: "Hall", parentId: "b2" },
    { id: "w", name: "West Hall", rank: "Hall", parentId: "b1" },
    { id: "l4", name: "Level 4", rank: "Level", parentId: "e1" },
  ];
  const job = projectWith(locations);
  const draft = hallDraft(["Level 4 / East Hall / Room 12", "Level 4 / West Hall / Room 12", "Level 4 / Panel Room"]);
  const missing = missingSchedulePlaces(draft, job);
  assert.equal(missing.some((item) => item.room === "Room 12" && item.floorId === "l4"), true);
  assert.equal(missing.some((item) => item.room === "Panel Room" && item.floorId === "l4"), true);
  assert.equal(
    missing.filter((item) => item.room === "Room 12").length,
    1,
  );
});

test("Add missing places matches the east hall room and leaves the west hall room unmatched", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Two building job",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "North Building", rank: "Building", parentId: "" })).ok, true);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "South Building", rank: "Building", parentId: "" })).ok, true);
  const north = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "North Building");
  const south = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "South Building");
  assert.ok(north);
  assert.ok(south);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "East Hall", rank: "Hall", parentId: north.id })).ok, true);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "East Hall", rank: "Hall", parentId: south.id })).ok, true);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "West Hall", rank: "Hall", parentId: north.id })).ok, true);
  const east = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "East Hall" && place.parentId === north.id);
  assert.ok(east);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Level 4", rank: "Level", parentId: east.id })).ok, true);
  const level = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "Level 4");
  assert.ok(level);
  const draft = hallDraft(["Level 4 / East Hall / Room 12", "Level 4 / West Hall / Room 12", "Level 4 / Panel Room", "Level 4 / Room 12"]);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, draft)).ok, true);
  const before = await store.projectFor("production", created.id, ada);
  assert.ok(before?.draft);
  const listed = missingSchedulePlaces(before.draft, before);
  assert.equal(listed.some((item) => item.room === "Room 12" && item.floorId === level.id), true);
  assert.equal(listed.some((item) => item.room === "Panel Room" && item.floorId === level.id), true);
  assert.equal(listed.filter((item) => item.room === "Room 12").length, 1);
  assert.equal((await store.addMissingSchedulePlaces("production", ada, created.id)).ok, true);
  const after = await store.projectFor("production", created.id, ada);
  assert.ok(after?.draft);
  const room = after.locations.find((place) => place.name === "Room 12" && place.parentId === level.id);
  const panel = after.locations.find((place) => place.name === "Panel Room" && place.parentId === level.id);
  assert.ok(room);
  assert.ok(panel);
  assert.equal(after.locations.filter((place) => place.name === "Level 4").length, 1);
  assert.equal(after.locations.filter((place) => place.name === "Room 12").length, 1);
  const places = valueRows(after.draft, after, null, "places");
  assert.equal(places.find((row) => row.raw === "Level 4 / East Hall / Room 12")?.resolved, room.id);
  assert.equal(places.find((row) => row.raw === "Level 4 / Panel Room")?.resolved, panel.id);
  assert.equal(places.find((row) => row.raw === "Level 4 / Room 12")?.resolved, room.id);
});

function projectWith(locations: LocationNode[]): Project {
  return {
    id: "job",
    name: "Two building job",
    owner: "Ada",
    timeZone: "America/Chicago",
    structureId: "building-hall-level-zone",
    ranks: ["Building", "Hall", "Level", "Zone"],
    locations,
    members: [{ id: "ada", sub: ada.sub, email: ada.email, name: "Ada", role: "admin" }],
    trades: [],
    companies: [],
    questions: [],
    datasets: [],
    draft: null,
  };
}

function hallDraft(locations: string[]): ImportDraft {
  return {
    datasetName: "Primavera P6",
    preset: "p6-schedule",
    fileName: "schedule.xer",
    sheetName: "",
    exportDate: "2026-12-06",
    dateOrder: "mdy",
    headers: ["Activity ID", "Activity Name", "Activity Status", "WBS Path", "Start", "Finish"],
    rows: locations.map((location, index) => [`A${100 + index}`, "Set equipment", "In Progress", location, "2026-12-01", "2026-12-10"]),
    columns: [
      { header: "Activity ID", use: "number" },
      { header: "Activity Name", use: "title" },
      { header: "Activity Status", use: "status" },
      { header: "WBS Path", use: "location" },
      { header: "Start", use: "start" },
      { header: "Finish", use: "finish" },
    ],
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}
