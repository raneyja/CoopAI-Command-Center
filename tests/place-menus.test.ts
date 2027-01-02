import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { ancestorIds, chooseRank, chosenPlaceId, placesUnder } from "../lib/locations";
import { reviewImport } from "../lib/import";
import type { LocationNode, Person } from "../lib/types";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-places-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

const tree: LocationNode[] = [
  { id: "b", name: "Data Center Demo 2025", rank: "Building", parentId: null },
  { id: "w", name: "West Plant", rank: "Building", parentId: null },
  { id: "h", name: "Hall A", rank: "Hall", parentId: "b" },
  { id: "f", name: "Floor 1", rank: "Level", parentId: "h" },
  { id: "f2", name: "Floor 2", rank: "Level", parentId: "h" },
  { id: "z", name: "DRY COOLER WEST", rank: "Zone", parentId: "f" },
  { id: "z2", name: "LVL 1 NE MECH RM", rank: "Zone", parentId: "f" },
];

test("each menu lists only the places inside the choice above it", () => {
  assert.deepEqual(
    placesUnder(tree, "Building", null).map((place) => place.name),
    ["Data Center Demo 2025", "West Plant"],
  );
  assert.deepEqual(placesUnder(tree, "Hall", "b").map((place) => place.name), ["Hall A"]);
  assert.deepEqual(placesUnder(tree, "Level", "h").map((place) => place.name), ["Floor 1", "Floor 2"]);
  assert.deepEqual(placesUnder(tree, "Zone", "f").map((place) => place.name), ["DRY COOLER WEST", "LVL 1 NE MECH RM"]);
  assert.deepEqual(ancestorIds(tree, "z"), ["b", "h", "f", "z"]);
});

test("stopping early keeps the last chosen place, and an earlier change clears what is under it", () => {
  assert.equal(chosenPlaceId(["b", "h", "f", ""]), "f");
  assert.equal(chosenPlaceId(["b", "h", "f", "z"]), "z");
  assert.equal(chosenPlaceId([""]), "");
  assert.deepEqual(chooseRank(["b", "h", "f", "z"], 0, "w"), ["w"]);
  assert.deepEqual(chooseRank(["b", "h", "f", "z"], 2, "f2"), ["b", "h", "f2"]);
  assert.equal(chosenPlaceId(chooseRank(["b", "h", "f", "z"], 0, "")), "");
});

test("a saved location match is one place, including when the last rank is left empty", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Data Center - Demo Project 1",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const building = await store.addPlaceRecord("production", ada, created.id, {
    name: "Data Center Demo 2025",
    rank: "Building",
    parentId: "",
  });
  assert.equal(building.ok, true);
  const project = await store.projectFor("production", created.id, ada);
  const buildingId = project?.locations.find((place) => place.name === "Data Center Demo 2025")?.id ?? "";
  const hall = await store.addPlaceRecord("production", ada, created.id, {
    name: "Hall A",
    rank: "Hall",
    parentId: buildingId,
  });
  assert.equal(hall.ok, true);
  const withHall = await store.projectFor("production", created.id, ada);
  const hallId = withHall?.locations.find((place) => place.name === "Hall A")?.id ?? "";
  const floor = await store.addPlaceRecord("production", ada, created.id, {
    name: "Floor 1",
    rank: "Level",
    parentId: hallId,
  });
  assert.equal(floor.ok, true);
  const withFloor = await store.projectFor("production", created.id, ada);
  const floorId = withFloor?.locations.find((place) => place.name === "Floor 1")?.id ?? "";
  assert.equal(
    (
      await store.addPlaceRecord("production", ada, created.id, {
        name: "DRY COOLER WEST",
        rank: "Zone",
        parentId: floorId,
      })
    ).ok,
    true,
  );
  await keepOldImport(ada, created.id);
  const started = await store.beginImport("production", ada, created.id, {
    datasetName: "Punch",
    preset: "procore-punch",
    fileName: "punch_list.csv",
    sheetName: "CSV",
    exportDate: "2026-12-15",
    dateOrder: "mdy",
    headers: ["#", "Status", "Location", "Trade"],
    rows: [["1", "Open", "Data Center Demo 2025>Floor 1>DRY COOLER WEST", "Electrical"]],
    columns: [
      { header: "#", use: "number" },
      { header: "Status", use: "status" },
      { header: "Location", use: "location" },
      { header: "Trade", use: "trade" },
    ],
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  });
  assert.equal(started.ok, true);
  const stopped = await store.saveValues("production", ada, created.id, {
    places: [{ raw: "Data Center Demo 2025>Floor 1>DRY COOLER WEST", to: floorId }],
    statuses: [{ raw: "Open", to: "open" }],
    trades: [],
    companies: [],
  });
  assert.equal(stopped.ok, true);
  const unfinished = await store.projectFor("production", created.id, ada);
  assert.ok(unfinished?.draft);
  assert.deepEqual(unfinished.draft.places, []);
  const zoneId = unfinished.locations.find((place) => place.name === "DRY COOLER WEST")?.id ?? "";
  const saved = await store.saveValues("production", ada, created.id, {
    places: [{ raw: "Data Center Demo 2025>Floor 1>DRY COOLER WEST", to: zoneId }],
    statuses: [{ raw: "Open", to: "open" }],
    trades: [],
    companies: [],
  });
  assert.equal(saved.ok, true);
  const ready = await store.projectFor("production", created.id, ada);
  assert.ok(ready?.draft);
  assert.deepEqual(ready.draft.places, [{ raw: "Data Center Demo 2025>Floor 1>DRY COOLER WEST", to: zoneId }]);
  const review = reviewImport(ready, ready.draft, null);
  assert.equal(review.records[0]?.placeId, zoneId);
  assert.equal(ready.ranks.length, 4);

  const shorter = await store.createProjectRecord("production", {
    name: "Hall only",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  assert.equal(shorter.ok, true);
  if (!shorter.ok) return;
  const hallOnly = await store.projectFor("production", shorter.id, ada);
  assert.deepEqual(hallOnly?.ranks, ["Hall"]);
});
