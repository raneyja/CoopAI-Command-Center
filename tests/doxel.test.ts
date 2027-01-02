import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { echo } from "./mock-model";
import { columnsFor, latestReportDate, reviewImport } from "../lib/import";
import { IMPORT_PRESETS } from "../lib/presets";
import type { ImportDraft, Person } from "../lib/types";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-doxel-"));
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

test("a new import offers Doxel and does not offer CxAlloy", () => {
  assert.equal(IMPORT_PRESETS.some((preset) => preset.id === "cxalloy-issues"), false);
  assert.equal(IMPORT_PRESETS.some((preset) => preset.id === "doxel-progress"), true);
});

test("Doxel keeps the latest capture and does not add a rollup to a detail row", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", { name: "Progress Job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "Electrical")).ok, true);
  const file = draft([
    ["01 Nov 2026", "Overall", "All", "All", "All", "90", "100", "demo units", "0.9", "1", "-2"],
    ["06 Dec 2026", "Overall", "All", "All", "All", "98.5", "100", "demo units", "0.985", "1", "-4"],
    ["06 Dec 2026", "Electrical", "All", "", "", "86.5", "100", "demo units", "0.865", "1", "-19"],
    ["06 Dec 2026", "Mechanical", "All", "", "", "91.5", "100", "demo units", "0.915", "1", "-8"],
    ["06 Dec 2026", "Overall", "All", "Floor 1", "All", "90", "100", "demo units", "0.9", "1", "-6"],
    ["06 Dec 2026", "Overall", "All", "Floor 2", "All", "80", "100", "demo units", "0.8", "1", "-12"],
    ["06 Dec 2026", "Electrical", "All", "Floor 2", "All", "70", "100", "demo units", "0.7", "1", "-14"],
    ["06 Dec 2026", "Mechanical", "All", "Floor 2", "All", "88", "100", "demo units", "0.88", "1", "-5"],
    ["06 Dec 2026", "Electrical", "Conduit", "Floor 1", "Zone A", "40", "50", "LF", "0.8", "1", "-3"],
    ["06 Dec 2026", "Electrical", "Conduit", "Floor 1", "All", "40", "50", "LF", "0.8", "1", "-3"],
  ]);
  assert.equal(file.columns.some((column) => column.use === ""), false);
  assert.equal(latestReportDate(file), "2026-12-06");
  const review = reviewImport(
    {
      id: created.id,
      name: "Progress Job",
      owner: "Ada",
      timeZone: "America/Chicago",
      structureId: "hall",
      ranks: ["Hall"],
      locations: [],
      members: [],
      trades: ["Electrical"],
      companies: [],
      questions: [],
      datasets: [],
      draft: null,
    },
    file,
    null,
  );
  assert.equal(review.records.filter((record) => record.rollup).length, 9);
  assert.equal(review.records.find((record) => record.zoneRaw === "Zone A")?.rollup, false);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, file)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const project = (await store.listProjects("production", ada)).find((item) => item.id === created.id);
  assert.ok(project);
  assert.equal(project.datasets[0]?.versions[0]?.exportDate, "2026-12-06");

  const ask = async (args: Record<string, unknown> = {}) => (await echo([project], "query_progress", args)).result;
  const overall = await echo([project], "query_progress");
  assert.deepEqual([overall.result.rows[0].installedPct, overall.result.rows[0].plannedPct, overall.result.rows[0].daysAheadBehind], [98.5, 100, -4]);
  assert.equal(overall.answer.asOf, "Dec 6, 2026");
  assert.equal((await ask({ trades: ["Electrical"] })).rows[0].installedPct, 86.5);
  assert.equal((await ask({ trades: ["Electrical"], places: ["Floor 1"] })).error, "no-data");
  assert.equal((await ask({ trades: ["Electrical"], places: ["Floor 1"], categories: ["Conduit"] })).rows[0].installedPct, 80);
  const ranked = await echo([project], "query_progress", { groupBy: "trade" });
  assert.equal(ranked.answer.visual, "rank");
  assert.deepEqual(ranked.answer.rank.map((row) => row.label), ["Electrical", "Mechanical"]);
  assert.equal((await ask({ groupBy: "floor" })).rows[0].label, "Floor 2");
  assert.equal((await ask({ groupBy: "trade", pace: "behind" })).total, 2);
});

test("progress ranking says when Doxel is not loaded, and a portfolio ranks projects", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const bare = await store.createProjectRecord("production", { name: "Empty Job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(bare.ok, true);
  if (!bare.ok) return;
  const empty = (await store.listProjects("production", ada)).find((item) => item.id === bare.id);
  assert.ok(empty);
  assert.equal((await echo([empty], "query_progress")).result.error, "missing-source");

  const first = await store.createProjectRecord("production", { name: "North Job", structureId: "hall", copyFromId: "", person: ada });
  const second = await store.createProjectRecord("production", { name: "South Job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(first.ok && second.ok, true);
  if (!first.ok || !second.ok) return;
  const north = draft([
    ["06 Dec 2026", "Overall", "All", "All", "All", "90", "100", "demo units", "0.9", "1", "-3"],
    ["06 Dec 2026", "Electrical", "All", "", "", "80", "100", "demo units", "0.8", "1", "-7"],
  ]);
  const south = draft([
    ["06 Dec 2026", "Overall", "All", "All", "All", "70", "100", "demo units", "0.7", "1", "-11"],
    ["06 Dec 2026", "Electrical", "All", "", "", "60", "100", "demo units", "0.6", "1", "-15"],
  ]);
  assert.equal((await keepOldImport(ada, first.id), await store.beginImport("production", ada, first.id, north)).ok, true);
  assert.equal((await store.acceptImport("production", ada, first.id)).ok, true);
  assert.equal((await keepOldImport(ada, second.id), await store.beginImport("production", ada, second.id, south)).ok, true);
  assert.equal((await store.acceptImport("production", ada, second.id)).ok, true);
  const visible = (await store.listProjects("production", ada)).filter((item) => item.name === "North Job" || item.name === "South Job");
  const ranked = await echo(visible, "query_progress", { groupBy: "project" });
  assert.equal(ranked.result.rows[0].label, "South Job");
  assert.equal(ranked.result.rows[0].installedPct, 70);
  const byTrade = await echo(visible, "query_progress", { groupBy: "trade" });
  assert.equal(byTrade.result.rows[0].label, "Electrical · South Job");
});
