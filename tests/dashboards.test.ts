import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { answerFromPlans, type Plan } from "../lib/answer";
import { columnsFor } from "../lib/import";
import type { ImportDraft, Person } from "../lib/types";
import { addStandard, onCustomer, onOwnCustomer } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-dash-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const sam: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };

function punch(rows: string[][], date: string): ImportDraft {
  const headers = ["#", "Title", "Status"];
  return {
    datasetName: "Procore punch",
    preset: "procore-punch",
    fileName: `punch_${date}.csv`,
    sheetName: "CSV",
    exportDate: date,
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

test("a saved chart uses the current file, and another person cannot save onto it", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = (await store.createProjectRecord("production", { name: "East Job", structureId: "hall", copyFromId: "", person: ada }));
  assert.equal(created.ok, true);
  if (!created.ok) return;
  await addStandard(ada, sam, created.id);
  const first = punch([["1", "Door", "Work Required"], ["2", "Paint", "Closed"]], "2026-12-01");
  assert.equal((await store.beginImport("production", ada, created.id, first)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const board = (await store.createDashboard("production", ada, created.id, "Weekly"));
  assert.equal(board.ok, true);
  if (!board.ok) return;
  const question = "how many punch items are still open?";
  assert.equal((await store.saveChart("production", ada, created.id, board.id, { title: "Open punch", question })).ok, true);
  assert.equal((await store.saveChart("production", sam, created.id, board.id, { title: "Open punch", question })).ok, false);
  const samBoard = await store.createDashboard("production", sam, created.id, "Sam weekly");
  assert.equal(samBoard.ok, true);
  if (samBoard.ok) {
    assert.equal((await store.saveChart("production", sam, created.id, samBoard.id, { title: "Open punch", question })).ok, true);
  }
  assert.equal((await store.projectDashboards("production", sam, created.id)).some((item) => item.id === board.id), false);
  assert.equal((await store.projectDashboards("production", ada, created.id)).some((item) => item.id === board.id), true);

  const before = (await store.projectFor("production", created.id, ada));
  assert.match(answerFromPlans(before ? [before] : [], question, [openPunch(question)]).lead, /^1 punch item is open/);

  const second = punch([["1", "Door", "Work Required"], ["3", "Glass", "Initiated"]], "2026-12-15");
  assert.equal((await store.beginImport("production", ada, created.id, second)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const after = (await store.projectFor("production", created.id, ada));
  const saved = after?.dashboards[0]?.charts[0];
  assert.equal(saved?.question, question);
  assert.match(answerFromPlans(after ? [after] : [], saved?.question ?? "", [openPunch(saved?.question ?? "")]).lead, /^2 punch items are open/);
  assert.equal(after?.dashboards[0]?.charts.length, 1);
});

test("a portfolio chart ranks only the projects this person can open", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const other: Person = { sub: "user:hidden", email: "hidden@example.com", name: "Hidden" };
  await onOwnCustomer(other);
  const adaProjects = (await store.listProjects("production", ada));
  const hidden = (await store.createProjectRecord("production", { name: "Hidden Job", structureId: "hall", copyFromId: "", person: other }));
  assert.equal(hidden.ok, true);
  if (!hidden.ok) return;
  const file = punch([["9", "Secret", "Work Required"]], "2026-12-15");
  assert.equal((await store.beginImport("production", other, hidden.id, file)).ok, true);
  assert.equal((await store.acceptImport("production", other, hidden.id)).ok, true);
  const board = (await store.createDashboard("production", ada, "", "Portfolio"));
  assert.equal(board.ok, true);
  if (!board.ok) return;
  const question = "which project has the most open items?";
  assert.equal((await store.saveChart("production", ada, "", board.id, { title: "Open by project", question })).ok, true);
  const visible = (await store.listProjects("production", ada));
  assert.equal(visible.some((project) => project.name === "Hidden Job"), false);
  const answer = answerFromPlans(visible, question, [openByProject(question)]);
  assert.match(answer.lead, /East Job has the most/);
  assert.equal(answer.lead.includes("Hidden"), false);
  assert.equal(adaProjects.length > 0, true);
  assert.equal((await store.portfolioDashboards("production", ada)).some((item) => item.name === "Portfolio"), true);
});

test("only the person who saved a portfolio dashboard can remove it or its charts", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const job = await store.createProjectRecord("production", { name: "Share job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(job.ok, true);
  if (!job.ok) return;
  if ((await store.customerSeat("production", sam))?.role !== "standard") await addStandard(ada, sam, job.id);
  const board = (await store.createDashboard("production", ada, "", "Ada board"));
  assert.equal(board.ok, true);
  if (!board.ok) return;
  assert.equal((await store.saveChart("production", ada, "", board.id, { title: "Open punch", question: "how many punch items are still open?" })).ok, true);
  const saved = (await store.portfolioDashboards("production", ada)).find((item) => item.id === board.id);
  assert.ok(saved);
  const chartId = saved?.charts[0]?.id ?? "";
  assert.equal((await store.portfolioDashboards("production", sam)).some((item) => item.id === board.id), false);
  assert.equal((await store.removeChart("production", sam, "", board.id, chartId)).ok, false);
  assert.equal((await store.removeDashboard("production", sam, "", board.id)).ok, false);
  assert.equal((await store.portfolioDashboards("production", ada)).find((item) => item.id === board.id)?.charts.length, 1);
  assert.equal((await store.removeChart("production", ada, "", board.id, chartId)).ok, true);
  assert.equal((await store.removeDashboard("production", ada, "", board.id)).ok, true);
  assert.equal((await store.portfolioDashboards("production", ada)).some((item) => item.id === board.id), false);
});

function openPunch(text: string): Plan {
  return {
    text,
    ask: "count",
    meaning: "open",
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
}

function openByProject(text: string): Plan {
  return { ...openPunch(text), ask: "group", groupBy: "project" };
}
