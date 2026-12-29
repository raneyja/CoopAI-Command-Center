import assert from "node:assert/strict";
import test from "node:test";
import { reviewImport, valueRows } from "../lib/import";
import { fillPlace, matchCompany } from "../lib/locations";
import type { ImportDraft, LocationNode, Project } from "../lib/types";

const tree: LocationNode[] = [
  { id: "b", name: "Data Center Demo 2025", rank: "Building", parentId: null },
  { id: "h", name: "Hall A", rank: "Hall", parentId: "b" },
  { id: "f", name: "Floor 1", rank: "Level", parentId: "h" },
  { id: "z", name: "DRY COOLER WEST", rank: "Zone", parentId: "f" },
  { id: "h2", name: "Hall B", rank: "Hall", parentId: "b" },
  { id: "f2", name: "Floor 1", rank: "Level", parentId: "h2" },
  { id: "z2", name: "Zone A2", rank: "Zone", parentId: "f" },
  { id: "b2", name: "Building 2", rank: "Building", parentId: null },
  { id: "h3", name: "Hall A", rank: "Hall", parentId: "b2" },
  { id: "f3", name: "Floor 2", rank: "Level", parentId: "h3" },
  { id: "z3", name: "Zone A2", rank: "Zone", parentId: "f3" },
];

test("a file location fills each named place, including a rank the file skipped", () => {
  const filled = fillPlace("Data Center Demo 2025>Floor 1>DRY COOLER WEST", tree.filter((place) => place.id !== "h2" && place.id !== "f2"));
  assert.deepEqual(filled.ids, ["b", "h", "f", "z"]);
  assert.equal(filled.placeId, "z");
  assert.equal(fillPlace("demo data center", tree).placeId, "");
  assert.equal(fillPlace("Data Center Demo 2025>Electrical>Panel Room (location confirmation pending)", tree).placeId, "");
  assert.equal(fillPlace("HA-L1-N", tree).placeId, "");
  const stopped = fillPlace("Data Center Demo 2025>Missing room", tree);
  assert.deepEqual(stopped.ids, []);
  assert.equal(stopped.placeId, "");
  const twice = fillPlace("Floor 1", tree);
  assert.equal(twice.placeId, "");
  assert.deepEqual(twice.ids, []);
});

test("a file location fills when every name sits on exactly one path, in any order", () => {
  const swapped = fillPlace("Data Center Demo 2025>Floor 1>Hall A>Zone A2", tree);
  assert.deepEqual(swapped.ids, ["b", "h", "f", "z2"]);
  assert.equal(swapped.placeId, "z2");
  const ordered = fillPlace("Data Center Demo 2025>Hall A>Floor 1>Zone A2", tree);
  assert.deepEqual(ordered.ids, ["b", "h", "f", "z2"]);
  assert.equal(ordered.placeId, "z2");
  const skipped = fillPlace("Data Center Demo 2025>Floor 1>DRY COOLER WEST", tree);
  assert.deepEqual(skipped.ids, ["b", "h", "f", "z"]);
  assert.equal(skipped.placeId, "z");
  assert.equal(fillPlace("Hall A", tree).placeId, "");
  assert.equal(fillPlace("Zone A2", tree).placeId, "");
});

test("a company fills only when exactly one project company has that name", () => {
  assert.equal(matchCompany("northline electric", ["Northline Electric", "Granite"]), "Northline Electric");
  assert.equal(matchCompany("Northline", ["Northline", "northline"]), "");
  assert.equal(matchCompany("Demo trade: Electrical", ["Northline"]), "");
});

test("a saved location match stays, and an unmatched file value stays unmatched", () => {
  const project: Project = {
    id: "job",
    name: "Job",
    owner: "Ada",
    timeZone: "America/Chicago",
    structureId: "building-hall-level-zone",
    ranks: ["Building", "Hall", "Level", "Zone"],
    locations: tree.filter((place) => place.id !== "h2" && place.id !== "f2"),
    members: [],
    trades: ["Electrical"],
    companies: ["Northline Electric"],
    questions: [],
    datasets: [],
    draft: null,
  };
  const draft: ImportDraft = {
    datasetName: "Punch",
    preset: "procore-punch",
    fileName: "punch.csv",
    sheetName: "CSV",
    exportDate: "2026-12-15",
    dateOrder: "mdy",
    headers: ["#", "Status", "Location", "Trade", "Company"],
    rows: [
      ["1", "Open", "Data Center Demo 2025>Floor 1>DRY COOLER WEST", "Electrical", "northline electric"],
      ["2", "Open", "Demo data center", "Demo trade: Electrical — spare panel", "Nobody"],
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
  };
  const places = valueRows(draft, project, null, "places");
  assert.equal(places.find((row) => row.raw.startsWith("Data Center"))?.resolved, "z");
  assert.equal(places.find((row) => row.raw === "Demo data center")?.resolved, "");
  assert.equal(valueRows(draft, project, null, "companies").find((row) => row.raw === "northline electric")?.resolved, "Northline Electric");
  assert.equal(valueRows(draft, project, null, "trades").find((row) => row.raw.startsWith("Demo trade"))?.resolved, "");
  const review = reviewImport(project, draft, null);
  assert.equal(review.records.find((record) => record.key === "1")?.placeId, "z");
  assert.equal(review.records.find((record) => record.key === "2")?.placeId, null);

  const saved = {
    id: "set",
    name: "Punch",
    preset: "procore-punch" as const,
    dateOrder: "mdy" as const,
    columns: [],
    places: [{ raw: "Data Center Demo 2025>Floor 1>DRY COOLER WEST", to: "f" }],
    statuses: [],
    trades: [],
    companies: [],
    versions: [],
    rejections: [],
  };
  assert.equal(valueRows(draft, project, saved, "places").find((row) => row.raw.startsWith("Data Center"))?.resolved, "f");
  draft.companies = [{ raw: "northline electric", to: "" }];
  assert.equal(valueRows(draft, project, null, "companies").find((row) => row.raw === "northline electric")?.needs, true);
});
