import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { answerFromPlans } from "../lib/answer";
import { columnsFor, latestReportDate, reviewImport } from "../lib/import";
import { IMPORT_PRESETS } from "../lib/presets";
import type { ImportDraft, Person } from "../lib/types";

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
  const created = await store.createProjectRecord("production", { name: "Progress Job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "Electrical")).ok, true);
  const file = draft([
    ["01 Nov 2026", "Overall", "All", "All", "All", "90", "100", "demo units", "0.9", "1", "-2"],
    ["06 Dec 2026", "Overall", "All", "All", "All", "98.5", "100", "demo units", "0.985", "1", "-4"],
    ["06 Dec 2026", "Electrical", "All", "", "", "86.5", "100", "demo units", "0.865", "1", "-19"],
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
  assert.equal(review.records.filter((record) => record.rollup).length, 4);
  assert.equal(review.records.find((record) => record.zoneRaw === "Zone A")?.rollup, false);
  assert.equal((await store.beginImport("production", ada, created.id, file)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const project = (await store.listProjects("production", ada)).find((item) => item.id === created.id);
  assert.ok(project);
  assert.equal(project.datasets[0]?.versions[0]?.exportDate, "2026-12-06");

  const overall = answerFromPlans([project], "What is overall progress?", []);
  assert.equal(overall.lead, "Overall progress is 98.5% installed and 100% planned, 4 days behind.");
  assert.equal(overall.asOf, "Dec 6, 2026");

  const electrical = answerFromPlans([project], "What is Electrical progress?", []);
  assert.equal(electrical.lead, "Electrical progress is 86.5% installed and 100% planned, 19 days behind.");
  assert.equal(electrical.lead.includes("126.5"), false);
  assert.equal(electrical.sourceLine, "Doxel progress · Dec 6, 2026");

  const floor = answerFromPlans([project], "What is Electrical progress on Floor 1?", []);
  assert.equal(floor.lead, "This capture has no single progress total for Floor 1.");
  assert.equal(floor.sourceLine, "Doxel progress · Dec 6, 2026");
  assert.deepEqual(floor.gaps, []);

  const conduit = answerFromPlans([project], "What is Electrical Conduit progress on Floor 1?", []);
  assert.equal(conduit.lead, "Electrical Conduit progress in Floor 1 is 80% installed and 100% planned, 3 days behind.");

  const critical = answerFromPlans([project], "What is on the critical path?", []);
  assert.equal(critical.lead, "Critical path is not available.");
});
