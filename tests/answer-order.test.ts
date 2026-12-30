import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { conversationOrder, sentenceRecords } from "../components/AnswerCard";
import { answerFromPlans, followUpAnswer, type Plan } from "../lib/answer";
import { columnsFor } from "../lib/import";
import { readTable } from "../lib/sheet";
import type { ImportDraft, Person } from "../lib/types";
import { onCustomer, onOwnCustomer } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-answer-order-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const fixtures = path.join(process.cwd(), "tests/fixtures");

function punch(rows: string[][], exportDate = "2026-12-15"): ImportDraft {
  const headers = ["#", "Title", "Status", "Location", "Trade", "Due Date", "Date Created", "Ball In Court"];
  return {
    datasetName: "Procore punch",
    preset: "procore-punch",
    fileName: `punch-${exportDate}.csv`,
    sheetName: "CSV",
    exportDate,
    dateOrder: "mdy",
    headers,
    rows,
    columns: columnsFor(headers, null, "procore-punch"),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

function schedule(fileName: string, exportDate?: string): ImportDraft {
  const table = readTable(fileName, readFileSync(path.join(fixtures, fileName)), "mdy");
  assert.equal("code" in table, false);
  if ("code" in table) throw new Error(table.code);
  const draft: ImportDraft = {
    datasetName: "Primavera P6",
    preset: "p6-schedule",
    fileName,
    sheetName: table.sheetName,
    exportDate: exportDate || table.exportDate || "",
    dateOrder: "mdy",
    headers: table.headers,
    rows: table.rows,
    columns: columnsFor(table.headers, null, "p6-schedule"),
    valuesConfirmed: true,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
  if (exportDate) {
    const dataAt = draft.headers.indexOf("Data date");
    draft.rows = draft.rows.map((row) => row.map((cell, index) => (index === dataAt ? exportDate : cell)));
  }
  return draft;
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

async function acceptPunch(store: typeof import("../lib/store"), projectId: string, rows: string[][], exportDate?: string) {
  assert.equal((await store.beginImport("production", ada, projectId, punch(rows, exportDate))).ok, true);
  assert.equal((await store.acceptImport("production", ada, projectId)).ok, true);
}

async function acceptSchedule(store: typeof import("../lib/store"), projectId: string, fileName = "schedule.xer", exportDate?: string) {
  assert.equal((await store.beginImport("production", ada, projectId, schedule(fileName, exportDate))).ok, true);
  assert.equal((await store.saveValues("production", ada, projectId, { places: [], statuses: [], trades: [], companies: [] })).ok, true);
  assert.equal((await store.acceptImport("production", ada, projectId)).ok, true);
}

test("a sentence answer puts the sentences above the expand control, and opening it shows those records", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", { name: "Order job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  await acceptPunch(store, created.id, [
    ["11", "Door", "Work Required", "", "Electrical", "2026-12-01", "2026-11-01", ""],
    ["12", "Paint", "Closed", "", "Electrical", "2026-12-20", "2026-11-02", ""],
    ["13", "Tile", "Initiated", "", "Plumbing", "2026-12-20", "2026-12-01", ""],
  ]);
  const project = await store.projectFor("production", created.id, ada);
  assert.ok(project);
  const counted = answerFromPlans([project], "How many punch items are still open?", [
    plan("How many punch items are still open?", { ask: "count", meaning: "open", source: "procore-punch" }),
  ]);
  assert.match(counted.lead, /^2 punch items are open/);
  assert.equal(counted.sourceLine.startsWith("Procore punch"), true);
  const order = conversationOrder(counted);
  assert.equal(order[0], "lead");
  assert.equal(order.indexOf("source") > order.indexOf("lead"), true);
  assert.equal(order.indexOf("expand") > order.indexOf("source"), true);
  assert.equal(order.includes("list"), false);
  assert.equal(sentenceRecords(counted).length, 2);
  assert.equal(sentenceRecords(counted).length, counted.evidence.length);

  const listed = answerFromPlans([project], "Show the open punch items", [
    plan("Show the open punch items", { ask: "list", meaning: "open", source: "procore-punch" }),
  ]);
  assert.equal(listed.visual, "list");
  assert.equal(listed.list.length, 2);
  assert.equal(sentenceRecords(listed).length, 0);
  assert.equal(conversationOrder(listed).includes("list"), true);
  assert.equal(conversationOrder(listed).includes("expand"), false);
});

test("a finish-date question uses the schedule only after it is accepted", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", { name: "Finish job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const empty = await store.projectFor("production", created.id, ada);
  const before = answerFromPlans([empty!], "What is the finish date?", []);
  assert.equal(before.lead, "The schedule is not in the files.");
  const beforePath = answerFromPlans([empty!], "What is the critical path?", []);
  assert.match(`${beforePath.lead} ${beforePath.rest}`, /schedule is not in the files/);

  assert.equal((await store.beginImport("production", ada, created.id, schedule("schedule.xer"))).ok, true);
  const drafting = await store.projectFor("production", created.id, ada);
  const stillMissing = answerFromPlans([drafting!], "What is the finish date?", []);
  assert.equal(stillMissing.lead, "The schedule is not in the files.");

  assert.equal((await store.saveValues("production", ada, created.id, { places: [], statuses: [], trades: [], companies: [] })).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const loaded = await store.projectFor("production", created.id, ada);
  const after = answerFromPlans([loaded!], "What is the finish date?", []);
  assert.equal(after.lead, "The project finishes Dec 20, 2026.");
  const path = answerFromPlans([loaded!], "What is the critical path?", []);
  assert.equal(path.lead, "2 activities are on the critical path.");
  assert.equal(path.list.length, 2);
  assert.equal(conversationOrder(path).includes("list"), true);
  assert.equal(conversationOrder(path).includes("expand"), false);
  const shownPath = followUpAnswer([loaded!], "show them", path);
  assert.ok(shownPath);
  assert.deepEqual(shownPath.list, path.list);
  assert.equal(shownPath.lead, path.lead);
});

test("the next question uses a newer accepted export, and a follow-up keeps the earlier records", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", { name: "Export job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  await acceptPunch(store, created.id, [
    ["11", "Door", "Work Required", "", "Electrical", "2026-12-01", "2026-11-01", ""],
    ["13", "Tile", "Initiated", "", "Plumbing", "2026-12-20", "2026-12-01", ""],
  ], "2026-12-15");
  const first = await store.projectFor("production", created.id, ada);
  const earlier = answerFromPlans([first!], "How many punch items are still open?", [
    plan("How many punch items are still open?", { ask: "count", meaning: "open", source: "procore-punch" }),
  ]);
  assert.match(earlier.lead, /^2 punch items are open/);
  assert.equal(earlier.evidence.length, 2);
  assert.match(earlier.sourceLine, /Dec 15, 2026/);

  await acceptPunch(store, created.id, [
    ["11", "Door", "Work Required", "", "Electrical", "2026-12-01", "2026-11-01", ""],
    ["13", "Tile", "Closed", "", "Plumbing", "2026-12-20", "2026-12-01", ""],
  ], "2026-12-22");
  const next = await store.projectFor("production", created.id, ada);
  const later = answerFromPlans([next!], "How many punch items are still open?", [
    plan("How many punch items are still open?", { ask: "count", meaning: "open", source: "procore-punch" }),
  ]);
  assert.match(later.lead, /^1 punch item is open/);
  assert.match(later.sourceLine, /Dec 22, 2026/);

  const shown = followUpAnswer([next!], "show them", earlier);
  assert.ok(shown);
  assert.equal(shown.list.length, 2);
  assert.deepEqual(shown.list.map((row) => row.title).sort(), ["Door", "Tile"]);
  assert.match(shown.lead, /^2 punch items are open/);
});

test("a portfolio question uses a schedule accepted on one project", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const lee: Person = { sub: "user:lee", email: "lee@example.com", name: "Lee" };
  await onOwnCustomer(lee);
  const first = await store.createProjectRecord("production", { name: "North job", structureId: "hall", copyFromId: "", person: lee });
  const second = await store.createProjectRecord("production", { name: "South job", structureId: "hall", copyFromId: "", person: lee });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (!first.ok || !second.ok) return;
  const before = await store.listProjects("production", lee);
  const missing = answerFromPlans(before, "What is the finish date?", []);
  assert.equal(missing.lead, "The schedule is not in the files.");

  assert.equal((await store.beginImport("production", lee, first.id, schedule("schedule.xer"))).ok, true);
  assert.equal((await store.saveValues("production", lee, first.id, { places: [], statuses: [], trades: [], companies: [] })).ok, true);
  assert.equal((await store.acceptImport("production", lee, first.id)).ok, true);
  const after = await store.listProjects("production", lee);
  const finish = answerFromPlans(after, "What is the finish date?", []);
  assert.equal(finish.lead, "The project finishes Dec 20, 2026.");
});

test("an open-item count does not include schedule activities", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", { name: "Count job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  await acceptPunch(store, created.id, [
    ["11", "Door", "Work Required", "", "Electrical", "2026-12-01", "2026-11-01", ""],
    ["13", "Tile", "Initiated", "", "Plumbing", "2026-12-20", "2026-12-01", ""],
    ["12", "Paint", "Closed", "", "Electrical", "2026-12-20", "2026-11-02", ""],
  ]);
  await acceptSchedule(store, created.id);
  const project = await store.projectFor("production", created.id, ada);
  assert.ok(project);
  const open = answerFromPlans([project], "How many items are open?", [
    plan("How many items are open?", { ask: "count", meaning: "open", source: "" }),
  ]);
  assert.equal(open.lead.includes("items are in the current file"), false);
  assert.equal(/^2 items are open/.test(open.lead), false);
  assert.equal(open.evidence.length, 0);
  const punch = answerFromPlans([project], "How many punch items are open?", [
    plan("How many punch items are open?", { ask: "count", meaning: "open", source: "procore-punch" }),
  ]);
  assert.match(punch.lead, /^2 punch items are open/);
  assert.equal(punch.evidence.length, 2);
  assert.equal(punch.sourceLine.includes("Primavera"), false);

  const named = answerFromPlans([project], "How many CxAlloy issues are open?", [
    plan("How many CxAlloy issues are open?", { ask: "count", meaning: "open", source: "cxalloy-issues" }),
  ]);
  assert.equal(named.lead, "CxAlloy issues are not in the files.");
});

test("a deleted file is gone from the next question", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", { name: "Delete job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  await acceptSchedule(store, created.id);
  const loaded = await store.projectFor("production", created.id, ada);
  const datasetId = loaded?.datasets.find((item) => item.preset === "p6-schedule")?.id ?? "";
  assert.equal((await store.removeDataset("production", ada, created.id, datasetId)).ok, true);
  const gone = await store.projectFor("production", created.id, ada);
  const finish = answerFromPlans([gone!], "What is the finish date?", []);
  assert.equal(finish.lead, "The schedule is not in the files.");
});
