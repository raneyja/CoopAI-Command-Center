import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { answerFromPlans } from "../lib/answer";
import { columnsFor, latestReportDate, reviewImport } from "../lib/import";
import { IMPORT_PRESETS } from "../lib/presets";
import type { ImportDraft, Person } from "../lib/types";
import { onCustomer } from "./on-customer";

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
  assert.equal((await store.beginImport("production", ada, created.id, file)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const project = (await store.listProjects("production", ada)).find((item) => item.id === created.id);
  assert.ok(project);
  assert.equal(project.datasets[0]?.versions[0]?.exportDate, "2026-12-06");

  const overall = answerFromPlans([project], "What is overall progress?", []);
  assert.equal(overall.lead, "Overall progress is 98.5% installed vs 100% planned, 4 days behind.");
  assert.equal(overall.asOf, "Dec 6, 2026");

  const electrical = answerFromPlans([project], "What is Electrical progress?", []);
  assert.equal(electrical.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");
  assert.equal(electrical.lead.includes("126.5"), false);
  assert.equal(electrical.sourceLine, "Doxel progress · Dec 6, 2026 · Latest capture");

  const floor = answerFromPlans([project], "What is Electrical progress on Floor 1?", []);
  assert.equal(floor.lead, "This capture has no single progress total for Floor 1.");
  assert.equal(floor.sourceLine, "Doxel progress · Dec 6, 2026 · Latest capture");
  assert.deepEqual(floor.gaps, []);

  const conduit = answerFromPlans([project], "What is Electrical Conduit progress on Floor 1?", []);
  assert.equal(conduit.lead, "Electrical Conduit progress in Floor 1 is 80% installed vs 100% planned, 3 days behind.");

  const critical = answerFromPlans([project], "What is on the critical path?", []);
  assert.equal(critical.lead, "Critical path is not available.");

  const furthest = answerFromPlans([project], "Which trade is furthest behind?", []);
  assert.equal(furthest.lead, "Electrical is furthest behind, 19 days behind, with 86.5% installed.");
  assert.equal(furthest.lead.includes("98.5"), false);
  assert.equal(furthest.visual, "rank");
  assert.equal(furthest.rank[0]?.label, "Electrical");
  assert.equal(furthest.sourceLine, "Doxel progress · Dec 6, 2026 · Latest capture");

  const byTrade = answerFromPlans([project], "progress by trade", []);
  assert.equal(byTrade.lead, "Electrical is furthest behind, 19 days behind, with 86.5% installed.");
  assert.equal(byTrade.rank.map((row) => row.label).includes("Mechanical"), true);

  const vs = answerFromPlans([project], "electrical vs mechanical progress", []);
  assert.match(vs.lead, /Electrical progress is 86.5% installed vs 100% planned, 19 days behind/);
  assert.match(vs.rest, /Mechanical progress is 91.5% installed vs 100% planned, 8 days behind/);

  const floorRank = answerFromPlans([project], "Which floor is furthest behind?", []);
  assert.equal(floorRank.lead, "Floor 2 is furthest behind, 12 days behind, with 80% installed.");

  const onFloor = answerFromPlans([project], "Which trade is furthest behind on Floor 2?", []);
  assert.equal(onFloor.lead, "Electrical is furthest behind, 14 days behind, with 70% installed.");

  const floorOne = answerFromPlans([project], "Which trade is furthest behind on Floor 1?", []);
  assert.equal(floorOne.lead, "This capture has no single progress total for Floor 1.");

  const behindList = answerFromPlans([project], "Which trades are behind?", []);
  assert.equal(behindList.lead, "2 trades are behind.");

  const behindCount = answerFromPlans([project], "How many trades are behind?", []);
  assert.equal(behindCount.lead, "2 trades are behind.");

  const days = answerFromPlans([project], "How many days behind are we?", []);
  assert.equal(days.lead, "Overall progress is 98.5% installed vs 100% planned, 4 days behind.");

  const schedule = answerFromPlans([project], "Are we on schedule?", []);
  assert.equal(schedule.lead, "Overall progress is 98.5% installed vs 100% planned, 4 days behind.");

  const electricalBehind = answerFromPlans([project], "Is electrical behind?", []);
  assert.equal(electricalBehind.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");

  const mixedFinish = answerFromPlans([project], "Which trade is furthest behind, and what is the finish date?", []);
  assert.equal(mixedFinish.lead, "Electrical is furthest behind, 19 days behind, with 86.5% installed.");
  assert.match([mixedFinish.rest, ...mixedFinish.gaps].join(" "), /schedule is not in the files/i);

  const company = answerFromPlans([project], "Which company is furthest behind?", []);
  assert.equal(company.lead, "That part is not available.");
  assert.equal(company.lead.includes("98.5"), false);
});

test("progress ranking says when Doxel is not loaded, and a portfolio ranks projects", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const bare = await store.createProjectRecord("production", { name: "Empty Job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(bare.ok, true);
  if (!bare.ok) return;
  const empty = (await store.listProjects("production", ada)).find((item) => item.id === bare.id);
  assert.ok(empty);
  const missing = answerFromPlans([empty], "Which trade is furthest behind?", []);
  assert.equal(missing.lead, "Progress vs plan is not in the files.");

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
  assert.equal((await store.beginImport("production", ada, first.id, north)).ok, true);
  assert.equal((await store.acceptImport("production", ada, first.id)).ok, true);
  assert.equal((await store.beginImport("production", ada, second.id, south)).ok, true);
  assert.equal((await store.acceptImport("production", ada, second.id)).ok, true);
  const visible = (await store.listProjects("production", ada)).filter((item) => item.name === "North Job" || item.name === "South Job");
  const ranked = answerFromPlans(visible, "Which project is furthest behind?", []);
  assert.equal(ranked.lead, "South Job is furthest behind, 11 days behind, with 70% installed.");
  assert.equal(ranked.lead.includes("80"), false);
  const portfolioTrade = answerFromPlans(visible, "Which trade is furthest behind?", []);
  assert.match(portfolioTrade.lead, /Electrical · South Job is furthest behind, 15 days behind, with 60% installed/);
});
