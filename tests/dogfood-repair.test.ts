import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { answerFromPlans, followUpAnswer, type Plan } from "../lib/answer";
import { columnsFor } from "../lib/import";
import type { ImportDraft, Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-dogfood-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

function draft(preset: ImportDraft["preset"], name: string, headers: string[], rows: string[][], exportDate = "2026-11-30"): ImportDraft {
  return {
    datasetName: name,
    preset,
    fileName: "export.csv",
    sheetName: "CSV",
    exportDate,
    dateOrder: "mdy",
    headers,
    rows,
    columns: columnsFor(headers, null, preset),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

function plan(text: string, over: Partial<Plan>): Plan {
  return {
    text,
    ask: "count",
    meaning: "any",
    overdue: false,
    olderThanDays: null,
    limit: null,
    sort: "count",
    source: "",
    place: "",
    trade: "",
    company: "",
    project: "",
    groupBy: "",
    missing: "",
    ...over,
  };
}

async function loadedProject() {
  const store = await import("../lib/store");
  const created = await store.createProjectRecord("production", { name: "Repair Job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error("create");
  const punch = draft("procore-punch", "Procore punch", ["#", "Title", "Status"], [
    ["1", "Door", "Work Required"],
    ["2", "Paint", "Closed"],
    ["3", "Tile", "Initiated"],
  ]);
  const rfi = draft("procore-rfi", "Procore RFIs", ["Number", "Subject", "Status"], [
    ["21", "Tray", "Open"],
    ["22", "Pad", "Closed"],
  ]);
  const acc = draft("acc-issues", "ACC issues", ["ID", "Title", "Status"], [
    ["A-1", "Seal", "Open"],
    ["A-2", "Label", "In Review"],
    ["A-3", "Paint", "Closed"],
  ]);
  const doxel = draft(
    "doxel-progress",
    "Doxel progress",
    ["report_date", "trade", "progress_category_name", "floor_name", "zone_name", "quantity_installed", "quantity_total", "unit", "percent_complete", "planned_percent_complete", "ahead_behind_days"],
    [
      ["06 Dec 2026", "Overall", "All", "All", "All", "90", "100", "demo units", "0.9", "1", "-4"],
      ["06 Dec 2026", "Stair", "All", "All", "All", "31.5", "100", "demo units", "0.315", "1", "-85"],
      ["06 Dec 2026", "Device", "All", "All", "All", "50.5", "100", "demo units", "0.505", "1", "-62"],
      ["06 Dec 2026", "Lighting", "All", "All", "All", "74.5", "100", "demo units", "0.745", "1", "-33"],
      ["06 Dec 2026", "Ceiling Panel", "All", "All", "All", "79.5", "100", "demo units", "0.795", "1", "-27"],
      ["06 Dec 2026", "Ceiling Tile", "All", "All", "All", "84.5", "100", "demo units", "0.845", "1", "-21"],
      ["06 Dec 2026", "Electrical", "All", "All", "All", "86.5", "100", "demo units", "0.865", "1", "-19"],
    ],
    "2026-12-06",
  );
  for (const file of [punch, rfi, doxel]) {
    assert.equal((await store.beginImport("production", ada, created.id, file)).ok, true);
    assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  }
  assert.equal((await store.beginImport("production", ada, created.id, acc)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id, { scope: "full" })).ok, true);
  const project = (await store.listProjects("production", ada)).find((item) => item.id === created.id);
  assert.ok(project);
  return { store, project, id: created.id };
}

test("follow-ups list the last open records, and a new question does not inherit that source", async () => {
  const { project } = await loadedProject();
  const rfi = answerFromPlans([project], "How many RFIs are open?", [plan("How many RFIs are open?", { ask: "count", meaning: "open", source: "procore-rfi" })]);
  assert.equal(rfi.lead, "1 RFI is open.");
  const shownRfi = followUpAnswer([project], "show me it", rfi);
  assert.ok(shownRfi);
  assert.equal(shownRfi.visual, "list");
  assert.equal(shownRfi.list.length, 1);
  assert.equal(shownRfi.list[0]?.title, "Tray");
  assert.equal(shownRfi.lead.includes("17608"), false);
  assert.match(shownRfi.lead, /1 RFI is open/);

  const acc = answerFromPlans([project], "How many ACC issues are open?", [plan("How many ACC issues are open?", { ask: "count", meaning: "open", source: "acc-issues" })]);
  assert.match(acc.lead, /2 ACC issues are open/);
  const shownAcc = followUpAnswer([project], "show me them", acc);
  assert.ok(shownAcc);
  assert.equal(shownAcc.list.length, 2);
  assert.equal(shownAcc.list.every((row) => row.source === "ACC"), true);

  const punch = answerFromPlans([project], "How many punch items are open?", [plan("How many punch items are open?", { ask: "count", meaning: "open", source: "procore-punch" })]);
  assert.equal(punch.lead, "2 punch items are open.");
  const shownPunch = followUpAnswer([project], "show me them", punch);
  assert.ok(shownPunch);
  assert.equal(shownPunch.list.length, 2);
  assert.equal(shownPunch.list.every((row) => row.source === "Procore"), true);

  const fresh = answerFromPlans([project], "How many punch items are open?", [plan("How many punch items are open?", { ask: "count", meaning: "open", source: "procore-punch" })]);
  assert.equal(fresh.lead, "2 punch items are open.");
  assert.equal(followUpAnswer([project], "How many punch items are open?", rfi), null);
  assert.equal(followUpAnswer([project], "show me the open punch items", rfi), null);
});

test("a missing CxAlloy file is a gap, and a loaded file with zero open can say 0", async () => {
  const { store, project, id } = await loadedProject();
  const missing = answerFromPlans([project], "How many CxAlloy issues are open?", [
    plan("How many CxAlloy issues are open?", { ask: "count", meaning: "open", source: "cxalloy-issues" }),
  ]);
  assert.equal(missing.lead, "CxAlloy issues are not in the files.");
  assert.equal(missing.lead.includes("0"), false);

  const cx = draft("cxalloy-issues", "CxAlloy issues", ["Issue Number", "Status"], [
    ["C-1", "Closed"],
    ["C-2", "Closed"],
  ]);
  assert.equal((await store.beginImport("production", ada, id, cx)).ok, true);
  assert.equal((await store.acceptImport("production", ada, id)).ok, true);
  const loaded = (await store.listProjects("production", ada)).find((item) => item.id === id);
  assert.ok(loaded);
  const zero = answerFromPlans([loaded], "How many CxAlloy issues are open?", [
    plan("How many CxAlloy issues are open?", { ask: "count", meaning: "open", source: "cxalloy-issues" }),
  ]);
  assert.equal(zero.lead, "0 CxAlloy issues are open.");
  assert.equal(zero.sourceLine, "CxAlloy issues · Nov 30, 2026");
});

test("two-part ranking keeps the punch rows, the finish date, and a short first wave", async () => {
  const { project } = await loadedProject();
  const both = answerFromPlans([project], "Which trade is furthest behind and how many punch items are open?", [
    plan("how many punch items are open?", { ask: "count", meaning: "open", source: "procore-punch" }),
  ]);
  assert.match(both.lead, /Stair is furthest behind, 85 days behind/);
  assert.match(both.lead, /2 punch items are open/);
  assert.equal(both.rank[0]?.label, "Stair");
  assert.equal(both.rank.length > 5, true);
  assert.equal(both.list.length, 2);
  assert.equal(both.list.every((row) => row.title === "Door" || row.title === "Tile"), true);

  const finish = answerFromPlans([project], "Which trade is furthest behind, and what is the finish date?", []);
  assert.equal(finish.lead, "Stair is furthest behind, 85 days behind.");
  assert.equal(finish.gaps.some((gap) => /finish date/i.test(gap)), true);
  assert.equal(finish.rank.length > 5, true);

  const electrical = answerFromPlans([project], "What is Electrical progress?", []);
  assert.equal(electrical.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");
  assert.match(electrical.sourceLine, /Latest capture/);
});
