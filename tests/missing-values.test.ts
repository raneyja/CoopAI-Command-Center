import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { valueRows } from "../lib/import";
import { missingPlaces, missingValues, placeGap } from "../lib/missing-values";
import type { ConfirmedValue } from "../lib/missing-values";
import type { ImportDraft, LocationNode, Person, Project } from "../lib/types";
import { addStandard, onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-missing-values-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const mia: Person = { sub: "user:mia", email: "mia@example.com", name: "Mia" };

test("a missing trade and a missing company are offered, and a file value can still match an existing name", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Name job",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "Electrical")).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "companies", "Voltex")).ok, true);
  const draft = punch(["Open", "Hall A / Room 1", "Pipe", "North Co"], ["Open", "Hall A / Room 1", "Elec", "Voltex"]);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, draft)).ok, true);
  const opened = await store.projectFor("production", created.id, ada);
  assert.ok(opened?.draft);
  const missing = missingValues(opened.draft, opened);
  assert.equal(missing.some((item) => item.kind === "trade" && item.name === "Pipe"), true);
  assert.equal(missing.some((item) => item.kind === "trade" && item.name === "Elec"), true);
  assert.equal(missing.some((item) => item.kind === "company" && item.name === "North Co"), true);
  assert.equal(missing.some((item) => item.kind === "company" && item.name === "Voltex"), false);
  assert.equal((await store.saveMatchRecord("production", ada, created.id, "trades", "Elec", "Electrical")).ok, true);
  const matched = await store.projectFor("production", created.id, ada);
  assert.ok(matched?.draft);
  assert.equal(valueRows(matched.draft, matched, null, "trades").find((row) => row.raw === "Elec")?.resolved, "Electrical");
  assert.equal((await store.addMissingValues("production", ada, created.id, [{ kind: "trade", name: "Pipe" }, { kind: "company", name: "North Co" }])).ok, true);
  const after = await store.projectFor("production", created.id, ada);
  assert.ok(after?.draft);
  assert.equal(after.trades.includes("Pipe"), true);
  assert.equal(after.companies.includes("North Co"), true);
  assert.equal(valueRows(after.draft, after, null, "trades").find((row) => row.raw === "Pipe")?.resolved, "Pipe");
  assert.equal(valueRows(after.draft, after, null, "companies").find((row) => row.raw === "North Co")?.resolved, "North Co");
  assert.equal(valueRows(after.draft, after, null, "trades").find((row) => row.raw === "Elec")?.resolved, "Electrical");
});

test("a missing hall, a missing floor, the same floor under two halls, and a path that names the floor first", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Hall job",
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
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "West Hall", rank: "Hall", parentId: building.id })).ok, true);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "South Building", rank: "Building", parentId: "" })).ok, true);
  const southBuilding = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "South Building");
  assert.ok(southBuilding);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "South Hall", rank: "Hall", parentId: southBuilding.id })).ok, true);
  const east = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "East Hall");
  const west = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "West Hall");
  assert.ok(east);
  assert.ok(west);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Level 4", rank: "Level", parentId: east.id })).ok, true);
  const eastLevel = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "Level 4");
  assert.ok(eastLevel);
  const raws = ["Level 4 / East Hall / Room 12", "Level 4 / West Hall / Room 12", "South Hall / Level 4 / Room 3"];
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, punch(...raws.map((raw) => ["Open", raw, "Electrical", "Voltex"] as const)))).ok, true);
  const opened = await store.projectFor("production", created.id, ada);
  assert.ok(opened?.draft);
  const listed = missingPlaces(opened.draft, opened);
  assert.equal(listed.some((item) => item.name === "Room 12" && item.parentId === eastLevel.id), true);
  assert.equal(listed.some((item) => item.name === "Level 4" && item.parentId === west.id), true);
  assert.equal(listed.some((item) => item.name === "Room 12" && item.underName === "West Hall"), true);
  assert.equal(listed.some((item) => item.name === "Level 4" && item.underName === "South Hall"), true);
  assert.equal((await store.addMissingValues("production", ada, created.id, confirmed(listed))).ok, true);
  const after = await store.projectFor("production", created.id, ada);
  assert.ok(after?.draft);
  const westLevel = after.locations.find((place) => place.name === "Level 4" && place.parentId === west.id);
  const eastRoom = after.locations.find((place) => place.name === "Room 12" && place.parentId === eastLevel.id);
  const westRoom = after.locations.find((place) => place.name === "Room 12" && place.parentId === westLevel?.id);
  assert.ok(westLevel);
  assert.ok(eastRoom);
  assert.ok(westRoom);
  const southHall = after.locations.find((place) => place.name === "South Hall" && place.parentId === southBuilding.id);
  const southLevel = after.locations.find((place) => place.name === "Level 4" && place.parentId === southHall?.id);
  assert.ok(southHall);
  assert.ok(southLevel);
  assert.notEqual(eastRoom.id, westRoom.id);
  assert.equal(after.locations.filter((place) => place.name === "Level 4" && place.parentId === west.id).length, 1);
  const places = valueRows(after.draft, after, null, "places");
  assert.equal(places.find((row) => row.raw === "Level 4 / East Hall / Room 12")?.resolved, eastRoom.id);
  assert.equal(places.find((row) => row.raw === "Level 4 / West Hall / Room 12")?.resolved, westRoom.id);
  assert.equal(placeGap("Level 4 / East Hall / Room 99", after, after.draft), "The project does not have Room 99 yet.");
});

test("a new name whose rank is not known stays unmatched until the admin confirms it", () => {
  const locations: LocationNode[] = [
    { id: "b", name: "North Building", rank: "Building", parentId: null },
    { id: "h", name: "East Hall", rank: "Hall", parentId: "b" },
  ];
  const job = shell(locations);
  const draft = punch(["Open", "Annex / Room 3", "", ""]);
  const listed = missingPlaces(draft, job);
  const annex = listed.find((item) => item.name === "Annex");
  assert.ok(annex);
  assert.equal(annex.needsRank, true);
  assert.equal(annex.rank, "");
  assert.equal(listed.some((item) => item.name === "Room 3" && item.rank === "Zone"), false);
});

test("a one-part name is offered under the one building, not as a room", () => {
  const locations: LocationNode[] = [{ id: "b", name: "North Building", rank: "Building", parentId: null }];
  const listed = missingPlaces(punch(["Open", "Yard", "", ""]), shell(locations));
  const yard = listed.find((item) => item.name === "Yard");
  assert.ok(yard);
  assert.equal(yard.rank, "Hall");
  assert.equal(yard.parentId, "b");
});

test("a standard user cannot import or add a missing value", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Member job",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  await addStandard(ada, mia, created.id);
  assert.equal((await keepOldImport(mia, created.id), await store.beginImport("production", mia, created.id, punch(["Open", "Yard", "Pipe", "North Co"]))).ok, false);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, punch(["Open", "Yard", "Pipe", "North Co"]))).ok, true);
  const blocked = await store.addMissingValues("production", mia, created.id, [
    { kind: "trade", name: "Pipe" },
    { kind: "company", name: "North Co" },
  ]);
  assert.equal(blocked.ok, false);
  if (blocked.ok) return;
  assert.equal(blocked.code, "admin-only");
  const after = await store.projectFor("production", created.id, ada);
  assert.deepEqual(after?.trades, []);
  assert.deepEqual(after?.companies, []);
});

test("two buildings do not guess which building a missing hall belongs to", () => {
  const locations: LocationNode[] = [
    { id: "b1", name: "North Building", rank: "Building", parentId: null },
    { id: "b2", name: "South Building", rank: "Building", parentId: null },
  ];
  const listed = missingPlaces(punch(["Open", "East Hall / Level 4 / Room 12", "", ""]), shell(locations));
  const hall = listed.find((item) => item.name === "East Hall");
  assert.ok(hall);
  assert.equal(hall.needsParent, true);
  assert.equal(hall.parentId, "");
});

test("an admin confirms a missing hall under the chosen building", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Two buildings",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "North Building", rank: "Building", parentId: "" })).ok, true);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "South Building", rank: "Building", parentId: "" })).ok, true);
  const north = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "North Building");
  assert.ok(north);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, punch(["Open", "East Hall", "", ""]))).ok, true);
  const opened = await store.projectFor("production", created.id, ada);
  assert.ok(opened?.draft);
  const hall = missingPlaces(opened.draft, opened).find((item) => item.name === "East Hall");
  assert.ok(hall);
  assert.equal(hall.needsParent, true);
  assert.equal(
    (
      await store.addMissingValues("production", ada, created.id, [
        { kind: "place", name: "East Hall", rank: "Hall", parentId: north.id, parentName: north.name, parentRank: "Building", underName: "" },
      ])
    ).ok,
    true,
  );
  const after = await store.projectFor("production", created.id, ada);
  const added = after?.locations.find((place) => place.name === "East Hall" && place.parentId === north.id);
  assert.ok(added);
  assert.equal(added.rank, "Hall");
  assert.ok(after?.draft);
  assert.equal(valueRows(after.draft, after, null, "places").find((row) => row.raw === "East Hall")?.resolved, added.id);
});

test("the next upload reuses a match saved for a value that was added", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Reuse added",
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
  const file = punch(["Open", "Level 4 / Room 12", "Pipe", "North Co"]);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, file)).ok, true);
  const opened = await store.projectFor("production", created.id, ada);
  assert.ok(opened?.draft);
  const listed = missingValues(opened.draft, opened);
  assert.equal((await store.addMissingValues("production", ada, created.id, confirmed(listed))).ok, true);
  const ready = await store.projectFor("production", created.id, ada);
  assert.ok(ready?.draft);
  const room = ready.locations.find((place) => place.name === "Room 12");
  assert.ok(room);
  assert.equal(
    (
      await store.saveValues("production", ada, created.id, {
        places: ready.draft.places,
        statuses: [{ raw: "Open", to: "open" }],
        trades: ready.draft.trades,
        companies: ready.draft.companies,
      })
    ).ok,
    true,
  );
  assert.equal((await store.acceptImport("production", ada, created.id, { oneTrade: true })).ok, true);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, punch(["Open", "Level 4 / Room 12", "Pipe", "North Co"]))).ok, true);
  const again = await store.projectFor("production", created.id, ada);
  const saved = again?.datasets.find((dataset) => dataset.name === "Punch") ?? null;
  assert.ok(again?.draft);
  assert.equal(valueRows(again.draft, again, saved, "places").find((row) => row.raw === "Level 4 / Room 12")?.resolved, room.id);
  assert.equal(valueRows(again.draft, again, saved, "trades").find((row) => row.raw === "Pipe")?.resolved, "Pipe");
  assert.equal(valueRows(again.draft, again, saved, "companies").find((row) => row.raw === "North Co")?.resolved, "North Co");
});

test("a missing hall does not put the room under another hall that already has the floor", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Missing hall job",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "North Building", rank: "Building", parentId: "" })).ok, true);
  const building = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "North Building");
  assert.ok(building);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Hall A", rank: "Hall", parentId: building.id })).ok, true);
  const hallA = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "Hall A");
  assert.ok(hallA);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Floor 1", rank: "Level", parentId: hallA.id })).ok, true);
  const floorA = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "Floor 1");
  assert.ok(floorA);
  const raw = "Floor 1 / Hall B / HB-L1-S";
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, punch(["Open", raw, "", ""]))).ok, true);
  const opened = await store.projectFor("production", created.id, ada);
  assert.ok(opened?.draft);
  const listed = missingPlaces(opened.draft, opened);
  const hallOffer = listed.find((item) => item.name === "Hall B");
  assert.ok(hallOffer);
  assert.equal(hallOffer.needsRank, true);
  assert.equal(hallOffer.needsParent, true);
  assert.equal(hallOffer.rank, "");
  assert.equal(listed.some((item) => item.name === "Floor 1"), false);
  assert.equal(listed.some((item) => item.name === "HB-L1-S"), false);
  assert.equal(listed.some((item) => item.name === "HB-L1-S" && item.parentId === floorA.id), false);
  assert.equal(
    (
      await store.addMissingValues("production", ada, created.id, [
        { kind: "place", name: "Hall B", rank: "Hall", parentId: building.id, parentName: building.name, parentRank: "Building", underName: "" },
      ])
    ).ok,
    true,
  );
  const confirmedHall = await store.projectFor("production", created.id, ada);
  assert.ok(confirmedHall?.draft);
  const next = missingPlaces(confirmedHall.draft, confirmedHall);
  assert.equal(next.some((item) => item.name === "Floor 1" && item.rank === "Level" && item.underName === "Hall B"), true);
  assert.equal(next.some((item) => item.name === "HB-L1-S" && item.underName === "Hall B"), true);
  assert.equal(next.some((item) => item.name === "HB-L1-S" && item.parentId === floorA.id), false);
  assert.equal((await store.addMissingValues("production", ada, created.id, confirmed(next))).ok, true);
  const after = await store.projectFor("production", created.id, ada);
  assert.ok(after?.draft);
  const hallB = after.locations.find((place) => place.name === "Hall B" && place.parentId === building.id);
  const floorB = after.locations.find((place) => place.name === "Floor 1" && place.parentId === hallB?.id);
  const room = after.locations.find((place) => place.name === "HB-L1-S" && place.parentId === floorB?.id);
  assert.ok(hallB);
  assert.ok(floorB);
  assert.ok(room);
  assert.equal(after.locations.some((place) => place.name === "HB-L1-S" && place.parentId === floorA.id), false);
  assert.equal(valueRows(after.draft, after, null, "places").find((row) => row.raw === raw)?.resolved, room.id);
});

test("a name that is too long is not added", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Long name job",
    structureId: "building",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const long = "A".repeat(81);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, punch(["Open", "Yard", long, "North Co"]))).ok, true);
  const blocked = await store.addMissingValues("production", ada, created.id, [{ kind: "trade", name: long }]);
  assert.equal(blocked.ok, false);
  if (blocked.ok) return;
  assert.equal(blocked.code, "short-name");
});

function confirmed(values: ReturnType<typeof missingValues>): ConfirmedValue[] {
  return values.flatMap((item) => {
    if (item.kind === "place") {
      if (item.needsRank || item.needsParent) return [];
      return [{
        kind: "place" as const,
        name: item.name,
        rank: item.rank,
        parentId: item.parentId,
        parentName: item.parentName,
        parentRank: item.parentRank,
        underName: item.underName,
      }];
    }
    return [item];
  });
}

function punch(...rows: (readonly [string, string, string, string])[]): ImportDraft {
  return {
    datasetName: "Punch",
    preset: "procore-punch",
    fileName: "punch.csv",
    sheetName: "CSV",
    exportDate: "2026-12-15",
    dateOrder: "mdy",
    headers: ["#", "Status", "Location", "Trade", "Company"],
    rows: rows.map((row, index) => [String(index + 1), ...row]),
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
  };
}

function shell(locations: LocationNode[]): Project {
  return {
    id: "job",
    name: "Job",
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
    dashboards: [],
    draft: null,
  };
}
