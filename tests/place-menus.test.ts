import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { ancestorIds, chooseRank, chosenPlaceId, placeMenusFor, placesUnder } from "../lib/locations";
import { reviewImport } from "../lib/import";
import type { LocationNode, Person } from "../lib/types";
import { loadDemo } from "./load-demo";
import { onCustomer } from "./on-customer";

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

test("a matched row shows the hall, floor, and room when the tree has no building", () => {
  const places: LocationNode[] = [
    { id: "h", name: "Hall A", rank: "Hall", parentId: null },
    { id: "b", name: "Hall B", rank: "Hall", parentId: null },
    { id: "f", name: "Floor 1", rank: "Level", parentId: "h" },
    { id: "z", name: "DRY COOLER WEST", rank: "Zone", parentId: "f" },
    { id: "c", name: "CUP", rank: "Zone", parentId: null },
  ];
  const menus = placeMenusFor(places, ancestorIds(places, "z"));
  assert.deepEqual(
    menus.map((menu) => menu.options.find((place) => place.id === menu.value)?.name),
    ["Hall A", "Floor 1", "DRY COOLER WEST"],
  );
  const unmatched = placeMenusFor(places, []);
  assert.equal(unmatched[0]?.value, "");
  assert.deepEqual(
    unmatched[0]?.options.map((place) => place.name),
    ["CUP", "Hall A", "Hall B"],
  );
  const plant = placeMenusFor(places, ancestorIds(places, "c"));
  assert.deepEqual(
    plant.map((menu) => menu.options.find((place) => place.id === menu.value)?.name),
    ["CUP"],
  );
  assert.deepEqual(
    plant[0]?.options.map((place) => place.name),
    ["CUP", "Hall A", "Hall B"],
  );
});

test("an unmatched row lists every place at the top when a hall and a zone sit together", () => {
  const places: LocationNode[] = [
    { id: "h", name: "Hall A", rank: "Hall", parentId: null },
    { id: "c", name: "CUP", rank: "Zone", parentId: null },
  ];
  const unmatched = placeMenusFor(places, []);
  assert.equal(unmatched.length, 1);
  assert.equal(unmatched[0]?.value, "");
  assert.deepEqual(
    unmatched[0]?.options.map((place) => place.name),
    ["CUP", "Hall A"],
  );
});

test("a shorter tree with different names still shows the matched place", () => {
  const places: LocationNode[] = [
    { id: "n", name: "North Court", rank: "Hall", parentId: null },
    { id: "d", name: "Deck 2", rank: "Level", parentId: "n" },
    { id: "s", name: "Suite 8", rank: "Zone", parentId: "d" },
    { id: "y", name: "Yard", rank: "Zone", parentId: null },
  ];
  const room = placeMenusFor(places, ancestorIds(places, "s"));
  assert.deepEqual(
    room.map((menu) => menu.options.find((place) => place.id === menu.value)?.name),
    ["North Court", "Deck 2", "Suite 8"],
  );
  const unmatched = placeMenusFor(places, []);
  assert.deepEqual(
    unmatched[0]?.options.map((place) => place.name),
    ["North Court", "Yard"],
  );
  const yard = placeMenusFor(places, ancestorIds(places, "y"));
  assert.equal(yard[0]?.options.find((place) => place.id === yard[0]?.value)?.name, "Yard");
  const fromLevel: LocationNode[] = [
    { id: "lv", name: "Mezzanine", rank: "Level", parentId: null },
    { id: "rm", name: "Cage 4", rank: "Zone", parentId: "lv" },
  ];
  const levelMenus = placeMenusFor(fromLevel, ancestorIds(fromLevel, "rm"));
  assert.deepEqual(
    levelMenus.map((menu) => menu.options.find((place) => place.id === menu.value)?.name),
    ["Mezzanine", "Cage 4"],
  );
  const fromZone: LocationNode[] = [{ id: "zn", name: "Loading Dock", rank: "Zone", parentId: null }];
  const zoneMenus = placeMenusFor(fromZone, ancestorIds(fromZone, "zn"));
  assert.equal(zoneMenus[0]?.options.find((place) => place.id === zoneMenus[0]?.value)?.name, "Loading Dock");
});

test("the current demo project still shows its matched places", async () => {
  const project = await loadDemo();
  const zone = project.locations.find((place) => place.name === "DRY COOLER WEST");
  assert.ok(zone);
  const menus = placeMenusFor(project.locations, ancestorIds(project.locations, zone.id));
  assert.deepEqual(
    menus.map((menu) => menu.options.find((place) => place.id === menu.value)?.name),
    ["Data Center Demo 2025", "Hall A", "Floor 1", "DRY COOLER WEST"],
  );
  assert.equal(menus[0]?.options.every((place) => place.rank === "Building"), true);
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
