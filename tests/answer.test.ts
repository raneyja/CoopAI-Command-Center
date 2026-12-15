import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { alignScope, buildAnswer, sentenceOk, suggestions, type Plan } from "../lib/answer";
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

test("open punch stays open, a closed row stays out, and a schedule question does not hide the count", async () => {
  const store = await import("../lib/store");
  const created = store.createProjectRecord("production", { name: "East Job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(store.addPlaceRecord("production", ada, created.id, { name: "East", rank: "Hall", parentId: "" }).ok, true);
  assert.equal(store.addPlaceRecord("production", ada, created.id, { name: "West", rank: "Hall", parentId: "" }).ok, true);
  assert.equal(store.addProjectName("production", ada, created.id, "trades", "Electrical").ok, true);
  assert.equal(store.addProjectName("production", ada, created.id, "trades", "Plumbing").ok, true);
  const headers = ["Item #", "Title", "Status", "Location", "Trade", "Due Date", "Date Created", "Ball In Court"];
  const punch = draft("procore-punch", "Procore punch", headers, [
    ["11", "Door", "Work Required", "East", "Electrical", "2026-12-01", "2026-11-01", "Ada Ruiz"],
    ["12", "Paint", "Closed", "East", "Electrical", "2026-12-20", "2026-11-02", ""],
    ["13", "Tile", "Initiated", "West", "Plumbing", "2026-12-20", "2026-12-01", ""],
    ["14", "Glass", "Ready for Review", "East", "Plumbing", "2026-12-20", "2026-12-10", ""],
  ]);
  assert.equal(store.beginImport("production", ada, created.id, punch).ok, true);
  assert.equal(store.acceptImport("production", ada, created.id).ok, true);
  const rfiHeaders = ["RFI #", "Subject", "Status", "Location", "Due Date"];
  const rfi = draft("procore-rfi", "Procore RFIs", rfiHeaders, [
    ["21", "Tray", "Open", "East", "2026-12-10"],
    ["22", "Pad", "Closed", "East", "2026-12-20"],
  ]);
  assert.equal(store.beginImport("production", ada, created.id, rfi).ok, true);
  assert.equal(store.acceptImport("production", ada, created.id).ok, true);

  const other = store.createProjectRecord("production", { name: "Hidden Job", structureId: "hall", copyFromId: "", person: sam });
  assert.equal(other.ok, true);
  if (!other.ok) return;
  const hidden = draft("procore-punch", "Procore punch", ["Item #", "Status"], [["99", "Work Required"]]);
  assert.equal(store.beginImport("production", sam, other.id, hidden).ok, true);
  assert.equal(store.acceptImport("production", sam, other.id).ok, true);

  const visible = store.listProjects("production", ada);
  assert.equal(visible.some((project) => project.name === "Hidden Job"), false);
  const project = visible.find((item) => item.id === created.id);
  assert.ok(project);

  const openPunch = buildAnswer([project], "how many punch items are still open?");
  assert.equal(openPunch.lead, "3 punch items are open.");
  assert.equal(openPunch.scopes.some((scope) => scope.includes("Across all statuses")), false);
  assert.equal(openPunch.lead.includes("12"), false);

  const listed = buildAnswer([project], "show me the punch");
  assert.match(listed.lead, /^4 punch items are in the current file/);
  assert.equal(listed.visual, "list");
  assert.equal(listed.scopes.includes("Across all statuses · Procore punch"), true);
  assert.equal(listed.list.length, 4);
  assert.equal(listed.list[0]?.key, "11");

  const chase = buildAnswer([project], "anything overdue I should chase?");
  assert.equal(chase.lead, "2 items are overdue.");
  assert.equal(chase.visual, "list");
  assert.deepEqual(chase.list.map((row) => row.key).sort(), ["11", "21"]);
  assert.match(chase.callout, /11/);
  assert.match(chase.callout, /14 days overdue/);

  const mixed = buildAnswer([project], "how many open punch items are in East, and when is substantial completion?");
  assert.match(mixed.lead, /2 punch items are open in East/);
  assert.equal(mixed.gaps.length, 1);
  assert.match(mixed.gaps[0] ?? "", /schedule/i);
  assert.equal(mixed.lead.includes("0"), false);

  const where = buildAnswer([project], "where are the open items?");
  assert.match(where.lead, /East has the most, with 3 items open/);
  assert.equal(where.visual, "rank");

  const top = buildAnswer([project], "top 2 open punch items");
  assert.equal(top.visual, "list");
  assert.match(top.lead, /2 of 3 punch items are open/);
  assert.equal(top.list.length, 2);

  const trend = buildAnswer([project], "how has open punch changed over time?");
  assert.match(trend.lead, /3 punch items are open/);
  assert.equal(trend.rest, "There is no trend yet.");
  assert.equal(trend.visual, "none");

  const widened: Plan = {
    text: "how many open punch items",
    ask: "count",
    meaning: "any",
    overdue: false,
    olderThanDays: null,
    limit: null,
    sort: "count",
    source: "procore-punch",
    place: "",
    trade: "",
    company: "",
    project: "",
    groupBy: "",
    missing: "",
  };
  const fixed = alignScope("how many open punch items", widened);
  assert.equal(fixed.meaning, "open");
  assert.equal(fixed.ask, "count");

  const portfolio = buildAnswer(visible, "which project has the most open items?");
  assert.match(portfolio.lead, /East Job has the most/);
  assert.equal(portfolio.lead.includes("Hidden"), false);
  assert.equal(portfolio.rank.some((row) => row.label === "Hidden Job"), false);

  const text = [openPunch, listed, chase, mixed, where, top, trend, portfolio].flatMap((answer) => [answer.lead, answer.rest, answer.callout, ...answer.gaps, ...answer.followups, ...answer.scopes]).join("\n");
  for (const word of banned) assert.equal(text.toLowerCase().includes(word), false, word);
  assert.equal(sentenceOk("99 items are open.", [3]), false);
  assert.equal(sentenceOk("A field is missing.", []), false);
  assert.equal(suggestions([project]).some((line) => line.toLowerCase().includes("hidden")), false);
});
