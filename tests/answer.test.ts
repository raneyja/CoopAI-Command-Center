import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { answerFromPlans, sentenceOk, type Plan } from "../lib/answer";
import { columnsFor } from "../lib/import";
import type { ImportDraft, Person } from "../lib/types";

const banned = ["catalog", "lookup", "partial", "register", "field", "publication", "not established"];

const dir = mkdtempSync(path.join(tmpdir(), "coopai-answer-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const sam: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };

function draft(preset: ImportDraft["preset"], name: string, headers: string[], rows: string[][]): ImportDraft {
  return {
    datasetName: name,
    preset,
    fileName: "export_2026-12-15.csv",
    sheetName: "CSV",
    exportDate: "2026-12-15",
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

test("a hand-written plan counts open punch, and a missing part stays beside that count", async () => {
  const store = await import("../lib/store");
  const created = (await store.createProjectRecord("production", { name: "East Job", structureId: "hall", copyFromId: "", person: ada }));
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "East", rank: "Hall", parentId: "" })).ok, true);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "West", rank: "Hall", parentId: "" })).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "Electrical")).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "Plumbing")).ok, true);
  const headers = ["Item #", "Title", "Status", "Location", "Trade", "Due Date", "Date Created", "Ball In Court"];
  const punch = draft("procore-punch", "Procore punch", headers, [
    ["11", "Door", "Work Required", "East", "Electrical", "2026-12-01", "2026-11-01", "Ada Ruiz"],
    ["12", "Paint", "Closed", "East", "Electrical", "2026-12-20", "2026-11-02", ""],
    ["13", "Tile", "Initiated", "West", "Plumbing", "2026-12-20", "2026-12-01", ""],
    ["14", "Glass", "Ready for Review", "East", "Plumbing", "2026-12-20", "2026-12-10", ""],
  ]);
  assert.equal((await store.beginImport("production", ada, created.id, punch)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const rfiHeaders = ["RFI #", "Subject", "Status", "Location", "Due Date"];
  const rfi = draft("procore-rfi", "Procore RFIs", rfiHeaders, [
    ["21", "Tray", "Open", "East", "2026-12-10"],
    ["22", "Pad", "Closed", "East", "2026-12-20"],
  ]);
  assert.equal((await store.beginImport("production", ada, created.id, rfi)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);

  const other = (await store.createProjectRecord("production", { name: "Hidden Job", structureId: "hall", copyFromId: "", person: sam }));
  assert.equal(other.ok, true);
  if (!other.ok) return;
  const hidden = draft("procore-punch", "Procore punch", ["Item #", "Status"], [["99", "Work Required"]]);
  assert.equal((await store.beginImport("production", sam, other.id, hidden)).ok, true);
  assert.equal((await store.acceptImport("production", sam, other.id)).ok, true);

  const visible = (await store.listProjects("production", ada));
  assert.equal(visible.some((project) => project.name === "Hidden Job"), false);
  const project = visible.find((item) => item.id === created.id);
  assert.ok(project);

  const sitting = answerFromPlans([project], "Punch still sitting open", [plan("Punch still sitting open", { ask: "count", meaning: "open", source: "procore-punch" })]);
  assert.equal(sitting.lead, "3 punch items are open.");
  assert.equal(sitting.lead.includes("12"), false);
  assert.equal(sitting.sourceLine, "Procore punch · Dec 15, 2026");
  assert.equal(sitting.evidence.length, 3);

  const east = answerFromPlans([project], "Open punch sitting in East", [plan("Open punch sitting in East", { ask: "count", meaning: "open", source: "procore-punch", place: "East" })]);
  assert.equal(east.lead, "2 punch items are open in East.");
  assert.equal(east.scopes.some((scope) => scope.includes("East")), true);
  assert.equal(east.sourceLine.includes("East"), false);
  assert.equal(east.sourceLine, "Procore punch · Dec 15, 2026");

  const stray = answerFromPlans([project], "How many punch items are open?", [plan("How many punch items are open?", { ask: "count", meaning: "open", source: "procore-punch", place: "East" })]);
  assert.equal(stray.lead, "3 punch items are open.");
  assert.equal(stray.scopes.some((scope) => scope.includes("East")), false);

  const split = answerFromPlans([project], "Open punch in East, and every punch item", [
    plan("Open punch in East", { ask: "count", meaning: "open", source: "procore-punch", place: "East" }),
    plan("every punch item", { ask: "count", meaning: "any", source: "procore-punch", place: "East" }),
  ]);
  assert.equal(split.lead, "2 punch items are open in East.");
  assert.match(split.rest, /4 punch items are in the current file/);
  assert.equal(split.scopes.filter((scope) => scope.includes("East")).length, 1);

  const jobs = answerFromPlans(visible, "Which job is carrying the most open punch", [plan("Which job is carrying the most open punch", { ask: "group", meaning: "open", source: "procore-punch", groupBy: "project" })]);
  assert.equal(jobs.lead, "East Job has the most, with 3 punch items open.");
  assert.equal(jobs.lead.includes("Hidden"), false);
  assert.equal(jobs.rank.some((row) => row.label === "Hidden Job"), false);

  const both = answerFromPlans([project], "Open punch in East, plus the finish date", [
    plan("Open punch in East", { ask: "count", meaning: "open", source: "procore-punch", place: "East" }),
    plan("Finish date", { ask: "missing", missing: "A finish date" }),
  ]);
  assert.equal(both.lead, "2 punch items are open in East.");
  assert.equal(both.gaps.length, 1);
  assert.equal(both.lead.includes("0"), false);
  assert.equal([both.lead, both.rest, ...both.gaps].join(" ").includes("99"), false);

  const listed = answerFromPlans([project], "Show the punch items", [plan("Show the punch items", { ask: "list", meaning: "any", source: "procore-punch" })]);
  assert.equal(listed.visual, "list");
  assert.equal(listed.sourceLine, "");
  assert.equal(listed.evidence.length, 0);

  const none = answerFromPlans([project], "Open punch in Nowhere", [plan("Open punch in Nowhere", { ask: "count", meaning: "open", source: "procore-punch", place: "Nowhere" })]);
  assert.equal(none.lead, "0 punch items are open in Nowhere.");
  assert.equal(none.sourceLine, "Procore punch · Dec 15, 2026");
  assert.equal(none.evidence.length, 0);

  const answers = [sitting, east, stray, split, jobs, both, listed, none];
  for (const answer of answers) assert.deepEqual(answer.followups, []);
  const text = answers.flatMap((answer) => [answer.lead, answer.rest, answer.callout, ...answer.gaps, ...answer.scopes]).join("\n");
  for (const word of banned) assert.equal(text.toLowerCase().includes(word), false, word);
  assert.equal(sentenceOk("99 items are open.", [3]), false);
  assert.equal(sentenceOk("A field is missing.", []), false);
});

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
