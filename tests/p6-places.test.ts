import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { columnsFor, reviewImport, scheduleReview, valueRows } from "../lib/import";
import { matchDoxelPlace } from "../lib/doxel-places";
import { fillPlace } from "../lib/locations";
import { readP6 } from "../lib/p6";
import { missingPlaces } from "../lib/missing-values";
import { missingSchedulePlaces } from "../lib/schedule-places";
import { readTable } from "../lib/sheet";
import type { ImportDraft, LocationNode, Person, Project } from "../lib/types";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-p6-places-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const fixtures = path.join(process.cwd(), "tests/fixtures");

const north: LocationNode[] = [
  { id: "b", name: "North Building", rank: "Building", parentId: null },
  { id: "h", name: "East Hall", rank: "Hall", parentId: "b" },
  { id: "l4", name: "Level 4", rank: "Level", parentId: "h" },
  { id: "l5", name: "Level 5", rank: "Level", parentId: "h" },
  { id: "r4", name: "Room 12", rank: "Zone", parentId: "l4" },
  { id: "r5", name: "Room 12", rank: "Zone", parentId: "l5" },
  { id: "u", name: "Utility", rank: "Zone", parentId: "l4" },
];

test("a slash path matches the last place under the named level", () => {
  assert.equal(fillPlace("Level 4 / Room 12", north).placeId, "r4");
  assert.equal(fillPlace("Level 5 / Room 12", north).placeId, "r5");
  assert.equal(fillPlace("level  4 / room 12", north).placeId, "r4");
  assert.equal(fillPlace("Level 4 / Room", north).placeId, "");
});

test("the same room name on two levels matches the level named in the path", () => {
  assert.equal(fillPlace("Level 4 / Room 12", north).placeId, "r4");
  assert.equal(fillPlace("Level 5 / Room 12", north).placeId, "r5");
  assert.equal(fillPlace("Room 12", north).placeId, "");
});

test("a missing last name stays unmatched and does not match the level", () => {
  const filled = fillPlace("Level 4 / Room 99", north);
  assert.equal(filled.placeId, "");
  assert.deepEqual(filled.ids, []);
});

test("a hall that is not on the room branch does not block a unique room under the named level", () => {
  assert.equal(fillPlace("Level 4 / East Hall / Room 12", north.filter((place) => place.id !== "r5")).placeId, "r4");
  const onlyWest: LocationNode[] = [
    { id: "b", name: "North Building", rank: "Building", parentId: null },
    { id: "w", name: "West Hall", rank: "Hall", parentId: "b" },
    { id: "l4", name: "Level 4", rank: "Level", parentId: "w" },
    { id: "r4", name: "Room 12", rank: "Zone", parentId: "l4" },
    { id: "e", name: "East Hall", rank: "Hall", parentId: "b" },
  ];
  assert.equal(fillPlace("Level 4 / East Hall / Room 12", onlyWest).placeId, "r4");
});

test("a level named in the path stays unmatched when the room is only under another level", () => {
  const onlyFour = north.filter((place) => place.id !== "r5");
  assert.equal(fillPlace("Level 5 / Room 12", onlyFour).placeId, "");
});

test("a Procore path that uses > still matches", () => {
  assert.equal(fillPlace("North Building>East Hall>Level 4>Utility", north).placeId, "u");
  assert.equal(fillPlace("North Building · Level 4 · Utility", north).placeId, "u");
});

test("P6 XML uses the same slash path rule as XER", () => {
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<APIBusinessObjects>
  <Project>
    <Name>North</Name>
    <DataDate>2026-12-06T17:00:00</DataDate>
    <ScheduledFinishDate>2027-03-02T17:00:00</ScheduledFinishDate>
  </Project>
  <WBS>
    <ObjectId>1</ObjectId>
    <Name>North</Name>
  </WBS>
  <WBS>
    <ObjectId>2</ObjectId>
    <Name>Level 4</Name>
    <ParentObjectId>1</ParentObjectId>
  </WBS>
  <WBS>
    <ObjectId>3</ObjectId>
    <Name>Room 12</Name>
    <ParentObjectId>2</ParentObjectId>
  </WBS>
  <Activity>
    <Id>A100</Id>
    <Name>Set equipment</Name>
    <Status>In Progress</Status>
    <WBSObjectId>3</WBSObjectId>
    <StartDate>2026-12-01T08:00:00</StartDate>
    <FinishDate>2026-12-10T17:00:00</FinishDate>
  </Activity>
</APIBusinessObjects>`;
  const table = readP6("schedule.xml", Buffer.from(xml));
  assert.equal("code" in table, false);
  if ("code" in table) return;
  assert.equal(table.rows[0]?.[3], "Level 4 / Room 12");
  assert.equal(fillPlace(table.rows[0]?.[3] ?? "", north).placeId, "r4");
});

test("the matcher does not name demo places", () => {
  const source = readFileSync(path.join(process.cwd(), "lib/locations.ts"), "utf8") + readFileSync(path.join(process.cwd(), "lib/schedule-places.ts"), "utf8");
  for (const name of ["Hall B", "Floor 1", "CUP", "Data Center Demo 2025", "Hall A", "East Hall", "West Hall", "Level 4", "Room 12", "Room 99", "Room 88"]) {
    assert.equal(source.includes(name), false);
  }
});

const twoHalls: LocationNode[] = [
  { id: "b", name: "North Building", rank: "Building", parentId: null },
  { id: "e", name: "East Hall", rank: "Hall", parentId: "b" },
  { id: "w", name: "West Hall", rank: "Hall", parentId: "b" },
  { id: "l4", name: "Level 4", rank: "Level", parentId: "e" },
  { id: "r12", name: "Room 12", rank: "Zone", parentId: "l4" },
];

function hallDraft(locations: string[]): ImportDraft {
  const draft = draftFromFixture("schedule.xer");
  draft.rows = locations.map((location, index) => {
    const row = [...(draft.rows[0] ?? ["A100", "Set equipment", "In Progress", location, "2026-12-01", "2026-12-10", "", "Electrical", "Voltex Electric"])];
    row[0] = `A${100 + index}`;
    row[3] = location;
    return row;
  });
  return draft;
}

test("a missing room stays under the hall named in the file, including a floor that hall does not have yet", () => {
  const job = projectWith(twoHalls);
  const draft = hallDraft(["Level 4 / East Hall / Room 99", "Level 4 / West Hall / Room 88", "Level 4 / Room 77"]);
  const missing = missingPlaces(draft, job);
  assert.equal(missing.some((item) => item.name === "Room 99" && item.parentId === "l4"), true);
  assert.equal(missing.some((item) => item.name === "Room 77" && item.parentId === "l4"), true);
  assert.equal(missing.some((item) => item.name === "Level 4" && item.parentId === "w"), true);
  assert.equal(missing.some((item) => item.name === "Room 88" && item.underName === "West Hall"), true);
  assert.equal(missing.some((item) => item.name === "Room 88" && item.parentId === "l4"), false);
});

test("Add missing places keeps a west hall room unmatched and does not create a second level", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Two hall job",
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
  const east = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "East Hall");
  const west = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "West Hall");
  assert.ok(east);
  assert.ok(west);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Level 4", rank: "Level", parentId: east.id })).ok, true);
  const level = (await store.projectFor("production", created.id, ada))?.locations.find((place) => place.name === "Level 4");
  assert.ok(level);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Room 12", rank: "Zone", parentId: level.id })).ok, true);
  const draft = hallDraft(["Level 4 / East Hall / Room 99", "Level 4 / West Hall / Room 88", "Level 4 / Room 77", "Level 4 / Room 12"]);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, draft)).ok, true);
  const before = await store.projectFor("production", created.id, ada);
  assert.ok(before?.draft);
  const listed = missingSchedulePlaces(before.draft, before);
  assert.deepEqual(
    listed.map((item) => item.room),
    ["Room 77", "Room 99"],
  );
  assert.equal((await store.addMissingSchedulePlaces("production", ada, created.id)).ok, true);
  const after = await store.projectFor("production", created.id, ada);
  assert.ok(after?.draft);
  const added = after.locations.find((place) => place.name === "Room 99" && place.parentId === level.id);
  const onlyLevel = after.locations.find((place) => place.name === "Room 77" && place.parentId === level.id);
  assert.ok(added);
  assert.ok(onlyLevel);
  assert.equal(after.locations.some((place) => place.name === "Room 88"), false);
  assert.equal(after.locations.filter((place) => place.name === "Level 4").length, 1);
  assert.equal(after.locations.some((place) => place.name === "Level 4" && place.parentId === west.id), false);
  const places = valueRows(after.draft, after, null, "places");
  assert.equal(places.find((row) => row.raw === "Level 4 / East Hall / Room 99")?.resolved, added?.id);
  assert.equal(places.find((row) => row.raw === "Level 4 / Room 77")?.resolved, onlyLevel?.id);
  assert.equal(places.find((row) => row.raw === "Level 4 / West Hall / Room 88")?.needs, true);
  assert.equal(places.find((row) => row.raw === "Level 4 / West Hall / Room 88")?.resolved, "");
  assert.equal(places.find((row) => row.raw === "Level 4 / Room 12")?.resolved, after.locations.find((place) => place.name === "Room 12")?.id);
  assert.equal(fillPlace("Level 4 / Room 12", after.locations).placeId, after.locations.find((place) => place.name === "Room 12")?.id);
  assert.equal(matchDoxelPlace("Level 4", "", after.locations), level.id);
  assert.deepEqual(after.trades, []);
  assert.deepEqual(after.companies, []);
});

function demoTree(): LocationNode[] {
  const places: LocationNode[] = [
    { id: "b", name: "Data Center Demo 2025", rank: "Building", parentId: null },
    { id: "ha", name: "Hall A", rank: "Hall", parentId: "b" },
    { id: "hb", name: "Hall B", rank: "Hall", parentId: "b" },
    { id: "cup", name: "CUP", rank: "Hall", parentId: "b" },
    { id: "f1", name: "Floor 1", rank: "Level", parentId: "ha" },
    { id: "f2", name: "Floor 2", rank: "Level", parentId: "ha" },
    { id: "f3", name: "Floor 3", rank: "Level", parentId: "hb" },
    { id: "rf", name: "Roof", rank: "Level", parentId: "hb" },
    { id: "ug", name: "Underground", rank: "Level", parentId: "hb" },
  ];
  const rooms: Record<string, string[]> = {
    f1: [
      "129 HIGH BAY", "130 HIGH BAY", "131 HIGH BAY", "132 HIGH BAY", "140 HIGH BAY", "141 HIGH BAY", "142 HIGH BAY", "143 HIGH BAY",
      "DRY COOLER EAST", "DRY COOLER WEST", "EXT NE", "EXT NW", "EXT SE", "EXT SW", "LVL 1 ADMIN", "LVL 1 NE CORE", "LVL 1 NE MECH RM",
      "LVL 1 NE STORAGE", "LVL 1 NW CORE", "LVL 1 NW MECH RM", "LVL 1 NW STORAGE", "LVL 1 SE CORE", "LVL 1 SE MECH RM", "LVL 1 SW CORE",
      "LVL 1 SW MECH RM", "LVL 1 SW STORAGE", "LVL 1SE STORAGE", "LVL 2 ADMIN", "LVL 2 DATA HALL NE", "LVL 2 DATA HALL NW", "LVL 2 DATA HALL SE",
      "LVL 2 DATA HALL SW", "LVL 2 NE GALLERY", "LVL 2 NE MECH RM", "LVL 2 NE STORAGE", "LVL 2 NW GALLERY", "LVL 2 NW MECH RM", "LVL 2 NW STORAGE",
      "LVL 2 SE GALLERY", "LVL 2 SE MECH RM", "LVL 2 SW GALLERY", "LVL 2 SW MECH RM", "UNDER BUILDING PAD", "UPS 129", "UPS 130", "UPS 131",
      "UPS 132", "UPS 140", "UPS 141", "UPS 142", "UPS 143",
    ],
    f2: [
      "129 HIGH BAY", "130 HIGH BAY", "131 HIGH BAY", "132 HIGH BAY", "140 HIGH BAY", "143 HIGH BAY", "LVL 2 ADMIN", "LVL 2 DATA HALL NE",
      "LVL 2 DATA HALL NW", "LVL 2 DATA HALL SE", "LVL 2 DATA HALL SW", "LVL 2 NE GALLERY", "LVL 2 NE MECH RM", "LVL 2 NE STORAGE",
      "LVL 2 NW GALLERY", "LVL 2 NW MECH RM", "LVL 2 NW STORAGE", "LVL 2 SE GALLERY", "LVL 2 SE MECH RM", "LVL 2 SE STORAGE",
      "LVL 2 SW GALLERY", "LVL 2 SW MECH RM", "LVL 2 SW STORAGE",
    ],
    f3: [
      "129 HIGH BAY", "130 HIGH BAY", "131 HIGH BAY", "132 HIGH BAY", "140 HIGH BAY", "141 HIGH BAY", "142 HIGH BAY", "143 HIGH BAY",
      "LOW ROOF", "LVL 2 DATA HALL NE", "LVL 2 DATA HALL SE", "LVL 2 DATA HALL SW", "LVL 2 NE GALLERY", "LVL 2 NE MECH RM", "LVL 2 NE STORAGE",
      "LVL 2 NW GALLERY", "LVL 2 NW MECH RM", "LVL 2 NW STORAGE", "LVL 2 SE GALLERY", "LVL 2 SE MECH RM", "LVL 2 SE STORAGE",
      "LVL 2 SW GALLERY", "LVL 2 SW MECH RM", "LVL 2 SW STORAGE", "LVL 3 DATA HALL EAST", "LVL 3 DATA HALL WEST", "LVL 3 NE", "LVL 3 NW",
      "LVL 3 SE", "LVL 3 SW",
    ],
    rf: ["HIGH ROOF", "LOW ROOF", "LVL 3 DATA HALL EAST", "LVL 3 NE", "LVL 3 NW", "LVL 3 SE"],
    ug: ["DRY COOLER EAST", "DRY COOLER WEST", "EXT NE", "EXT NW", "EXT SE", "EXT SW", "UNDER BUILDING PAD", "UNDERGROUND SITE"],
  };
  for (const [parentId, names] of Object.entries(rooms)) {
    for (const name of names) places.push({ id: `${parentId}-${name}`, name, rank: "Zone", parentId });
  }
  return places;
}

function projectWith(locations: LocationNode[]): Project {
  return {
    id: "job",
    name: "Data Center - Demo Project 1",
    owner: "Ada",
    timeZone: "America/Chicago",
    structureId: "building-hall-level-zone",
    ranks: ["Building", "Hall", "Level", "Zone"],
    locations,
    members: [{ id: "ada", sub: ada.sub, email: ada.email, name: "Ada", role: "admin" }],
    trades: ["Electrical"],
    companies: ["Voltex Electric"],
    questions: [],
    datasets: [],
    draft: null,
  };
}

function demoDraft(): ImportDraft {
  const table = readTable("DataCenterDemo2025_P6_Schedule.xer", readFileSync(path.join(fixtures, "DataCenterDemo2025_P6_Schedule.xer")), "mdy");
  assert.equal("code" in table, false);
  if ("code" in table) throw new Error(table.code);
  return {
    datasetName: "Primavera P6",
    preset: "p6-schedule",
    fileName: "DataCenterDemo2025_P6_Schedule.xer",
    sheetName: table.sheetName,
    exportDate: table.exportDate || "",
    dateOrder: "mdy",
    headers: table.headers,
    rows: table.rows,
    columns: columnsFor(table.headers, null, "p6-schedule"),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

test("the demo schedule matches existing rooms and leaves missing last places unmatched", () => {
  const draft = demoDraft();
  const job = projectWith(demoTree());
  const places = valueRows(draft, job, null, "places");
  const byRaw = new Map(places.map((row) => [row.raw, row]));
  assert.equal(byRaw.get("Floor 1 / LVL 1 SE MECH RM")?.resolved, "f1-LVL 1 SE MECH RM");
  assert.equal(byRaw.get("Floor 2 / 129 HIGH BAY")?.resolved, "f2-129 HIGH BAY");
  assert.equal(byRaw.get("Floor 3 / 129 HIGH BAY")?.resolved, "f3-129 HIGH BAY");
  assert.equal(byRaw.get("CUP")?.resolved, "cup");
  assert.equal(byRaw.get("Floor 1 / Panel Room")?.needs, true);
  assert.equal(byRaw.get("Floor 1 / Panel Room")?.resolved, "");
  assert.equal(byRaw.get("Floor 1 / Hall A / Zone A2")?.needs, true);
  assert.equal(fillPlace("Floor 1 / Panel Room", job.locations).placeId, "");
  const missing = missingSchedulePlaces(draft, job);
  assert.equal(missing.some((item) => item.room === "Panel Room" && item.floor === "Floor 1"), true);
  assert.equal(missing.some((item) => item.room === "Zone A2" && item.floor === "Floor 1"), true);
  assert.equal(missing.some((item) => item.room === "Hall A"), false);
  const tradesBefore = [...job.trades];
  const companiesBefore = [...job.companies];
  assert.equal(valueRows(draft, job, null, "trades").some((row) => row.raw !== "Electrical" && row.resolved === ""), true);
  assert.equal(valueRows(draft, job, null, "companies").some((row) => row.raw !== "Voltex Electric" && row.needs), true);
  assert.deepEqual(job.trades, tradesBefore);
  assert.deepEqual(job.companies, companiesBefore);
});

test("Add missing places creates the last name under the named level and then matches those rows", async () => {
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
  const planned = demoTree();
  const ids = new Map<string, string>();
  for (const place of planned) {
    const parentId = place.parentId ? ids.get(place.parentId) ?? "" : "";
    assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: place.name, rank: place.rank, parentId })).ok, true);
    const saved = (await store.projectFor("production", created.id, ada))?.locations.find(
      (item) => item.name === place.name && item.parentId === (parentId || null),
    );
    assert.ok(saved);
    ids.set(place.id, saved.id);
  }
  const draft = demoDraft();
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, draft)).ok, true);
  const before = await store.projectFor("production", created.id, ada);
  assert.ok(before?.draft);
  assert.equal(valueRows(before.draft, before, null, "places").find((row) => row.raw === "Floor 1 / Panel Room")?.needs, true);
  assert.equal((await store.addMissingSchedulePlaces("production", ada, created.id)).ok, true);
  const after = await store.projectFor("production", created.id, ada);
  assert.ok(after?.draft);
  const floor1 = after.locations.find((place) => place.name === "Floor 1");
  const panel = after.locations.find((place) => place.name === "Panel Room" && place.parentId === floor1?.id);
  const zone = after.locations.find((place) => place.name === "Zone A2" && place.parentId === floor1?.id);
  assert.ok(panel);
  assert.ok(zone);
  assert.equal(panel?.rank, "Zone");
  const places = valueRows(after.draft, after, null, "places");
  assert.equal(places.find((row) => row.raw === "Floor 1 / Panel Room")?.resolved, panel?.id);
  assert.equal(places.find((row) => row.raw === "Floor 1 / Hall A / Zone A2")?.resolved, zone?.id);
  assert.equal(places.find((row) => row.raw === "Floor 2 / 129 HIGH BAY")?.resolved, after.locations.find((place) => place.name === "129 HIGH BAY" && place.parentId === after.locations.find((item) => item.name === "Floor 2")?.id)?.id);
  assert.deepEqual(after.trades, []);
  assert.deepEqual(after.companies, []);
  const review = reviewImport(after, after.draft, null);
  const schedule = scheduleReview(review.records);
  assert.equal(review.items, 2697);
  assert.equal(schedule.dataDate, "2026-12-06");
  assert.equal(schedule.scheduledFinish, "2027-03-02");
});

test("the next upload of the same schedule name reuses saved location, trade, company, and status matches", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Reuse job",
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
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "Electrical")).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "companies", "Voltex Electric")).ok, true);
  const first = draftFromFixture("schedule.xer");
  first.rows = first.rows.map((row) => {
    const next = [...row];
    next[3] = "Level 4 / Room 12";
    return next;
  });
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, first)).ok, true);
  const opened = await store.projectFor("production", created.id, ada);
  assert.ok(opened?.draft);
  const room = opened.locations.find((place) => place.name === "Room 12");
  assert.equal(valueRows(opened.draft, opened, null, "places").find((row) => row.raw === "Level 4 / Room 12")?.resolved, room?.id);
  assert.equal(
    (
      await store.saveValues("production", ada, created.id, {
        places: [{ raw: "Level 4 / Room 12", to: room?.id ?? "" }],
        statuses: [
          { raw: "In progress", to: "open" },
          { raw: "Not started", to: "open" },
          { raw: "Complete", to: "closed" },
        ],
        trades: [{ raw: "Electrical", to: "Electrical" }],
        companies: [{ raw: "Voltex Electric", to: "Voltex Electric" }],
      })
    ).ok,
    true,
  );
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const second = draftFromFixture("schedule.xer");
  second.rows = second.rows.map((row) => {
    const next = [...row];
    next[3] = "Level 4 / Room 12";
    return next;
  });
  second.exportDate = "2026-12-13";
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, second)).ok, true);
  const again = await store.projectFor("production", created.id, ada);
  const saved = again?.datasets.find((dataset) => dataset.name === "Primavera P6") ?? null;
  assert.ok(again?.draft);
  assert.equal(valueRows(again.draft, again, saved, "places").find((row) => row.raw === "Level 4 / Room 12")?.resolved, room?.id);
  assert.equal(valueRows(again.draft, again, saved, "trades").find((row) => row.raw === "Electrical")?.resolved, "Electrical");
  assert.equal(valueRows(again.draft, again, saved, "companies").find((row) => row.raw === "Voltex Electric")?.resolved, "Voltex Electric");
  assert.equal(valueRows(again.draft, again, saved, "statuses").find((row) => row.raw === "Complete")?.resolved, "closed");
});

function draftFromFixture(fileName: string): ImportDraft {
  const table = readTable(fileName, readFileSync(path.join(fixtures, fileName)), "mdy");
  assert.equal("code" in table, false);
  if ("code" in table) throw new Error(table.code);
  return {
    datasetName: "Primavera P6",
    preset: "p6-schedule",
    fileName,
    sheetName: table.sheetName,
    exportDate: table.exportDate || "",
    dateOrder: "mdy",
    headers: table.headers,
    rows: table.rows,
    columns: columnsFor(table.headers, null, "p6-schedule"),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}
