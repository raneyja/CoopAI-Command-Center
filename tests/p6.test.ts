import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { answerFromPlans } from "../lib/answer";
import { columnsFor, reviewImport, scheduleReview, valueRows } from "../lib/import";
import { IMPORT_PRESETS } from "../lib/presets";
import { readTable } from "../lib/sheet";
import type { ImportDraft, Person, Project } from "../lib/types";
import { onCustomer } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-p6-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const fixtures = path.join(process.cwd(), "tests/fixtures");

function draftFrom(fileName: string, preset: ImportDraft["preset"] = "p6-schedule"): ImportDraft {
  const table = readTable(fileName, readFileSync(path.join(fixtures, fileName)), "mdy");
  assert.equal("code" in table, false);
  if ("code" in table) throw new Error(table.code);
  return {
    datasetName: "Primavera P6",
    preset,
    fileName,
    sheetName: table.sheetName,
    exportDate: table.exportDate || "",
    dateOrder: "mdy",
    headers: table.headers,
    rows: table.rows,
    columns: columnsFor(table.headers, null, preset),
    valuesConfirmed: true,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

function project(): Project {
  return {
    id: "job",
    name: "Job",
    owner: "Ada",
    timeZone: "America/Chicago",
    structureId: "hall",
    ranks: ["Hall"],
    locations: [],
    members: [{ id: "ada", sub: ada.sub, email: ada.email, name: "Ada", role: "admin" }],
    trades: ["Electrical"],
    companies: ["Voltex Electric"],
    questions: [],
    datasets: [],
    draft: null,
  };
}

test("a new import offers Primavera P6", () => {
  assert.equal(IMPORT_PRESETS.some((preset) => preset.id === "p6-schedule"), true);
});

test("an XER becomes one row per activity, with the file dates and the known columns matched", () => {
  const draft = draftFrom("schedule.xer");
  assert.equal(draft.rows.length, 3);
  assert.equal(draft.exportDate, "2026-12-06");
  assert.equal(draft.columns.every((column) => column.use !== ""), true);
  assert.deepEqual(
    draft.rows.map((row) => row[2]),
    ["In progress", "Not started", "Complete"],
  );
  assert.equal(draft.rows[0][3], "Floor 1 / EXT NE");
  assert.equal(draft.rows[0][4], "Electrical");
  assert.equal(draft.rows[0][5], "Voltex Electric");
  assert.equal(draft.rows[0][14], "2027-03-02");
});

test("P6 XML with the same activity fields reads the same way", () => {
  const draft = draftFrom("schedule.xml");
  assert.equal(draft.rows.length, 1);
  assert.equal(draft.rows[0][0], "A100");
  assert.equal(draft.rows[0][2], "In progress");
  assert.equal(draft.rows[0][5], "Voltex Electric");
  assert.equal(draft.exportDate, "2026-12-06");
  assert.equal(draft.rows[0][14], "2027-03-02");
});

test("value match lists every location, status, trade, and company from the schedule", () => {
  const draft = draftFrom("schedule.xer");
  draft.valuesConfirmed = false;
  const job = project();
  assert.deepEqual(
    valueRows(draft, job, null, "places").map((row) => row.raw).sort(),
    ["Floor 1", "Floor 1 / EXT NE"],
  );
  assert.deepEqual(
    valueRows(draft, job, null, "statuses").map((row) => row.raw).sort(),
    ["Complete", "In progress", "Not started"],
  );
  assert.deepEqual(
    valueRows(draft, job, null, "trades").map((row) => row.raw).sort(),
    ["Concrete", "Electrical", "Wall Gypboard"],
  );
  assert.deepEqual(
    valueRows(draft, job, null, "companies").map((row) => row.raw).sort(),
    ["Summit Interiors", "Voltex Electric"],
  );
});

test("review reads the activity count, data date, scheduled finish, and critical count from the file", () => {
  const draft = draftFrom("schedule.xer");
  const review = reviewImport(project(), draft, null);
  const schedule = scheduleReview(review.records);
  assert.equal(review.items, 3);
  assert.equal(schedule.dataDate, "2026-12-06");
  assert.equal(schedule.scheduledFinish, "2027-03-02");
  assert.equal(schedule.critical, 2);
});

test("accept keeps the schedule, and a later file with the same name is a new version", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", { name: "Schedule job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const first = draftFrom("schedule.xer");
  assert.equal((await store.beginImport("production", ada, created.id, first)).ok, true);
  assert.equal((await store.saveValues("production", ada, created.id, { places: [], statuses: [], trades: [], companies: [] })).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const accepted = await store.projectFor("production", created.id, ada);
  const dataset = accepted?.datasets.find((item) => item.preset === "p6-schedule");
  assert.equal(dataset?.versions.filter((version) => version.current).length, 1);
  assert.equal(dataset?.versions[0]?.records.length, 3);
  assert.equal(dataset?.versions[0]?.exportDate, "2026-12-06");

  const second = draftFrom("schedule.xer");
  second.fileName = "schedule-later.xer";
  second.exportDate = "2026-12-13";
  const dataAt = second.headers.indexOf("Data date");
  second.rows = second.rows.map((row) => row.map((cell, index) => (index === dataAt ? "2026-12-13" : cell)));
  assert.equal((await store.beginImport("production", ada, created.id, second)).ok, true);
  assert.equal((await store.saveValues("production", ada, created.id, { places: [], statuses: [], trades: [], companies: [] })).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const again = await store.projectFor("production", created.id, ada);
  const versions = again?.datasets.find((item) => item.preset === "p6-schedule")?.versions ?? [];
  assert.equal(versions.length, 2);
  assert.equal(versions.filter((version) => version.current).length, 1);
  assert.equal(versions.find((version) => version.current)?.fileName, "schedule-later.xer");
});

test("finish date and critical path come from the accepted schedule, and stay a gap when none is loaded", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", { name: "Answer job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const empty = await store.projectFor("production", created.id, ada);
  const missing = answerFromPlans([empty!], "What is the finish date?", []);
  assert.equal(missing.lead, "The schedule is not in the files.");
  assert.equal(missing.rest, "");
  const missingPath = answerFromPlans([empty!], "What is the critical path?", []);
  assert.match(missingPath.rest, /schedule is not in the files/);

  const draft = draftFrom("schedule.xer");
  assert.equal((await store.beginImport("production", ada, created.id, draft)).ok, true);
  assert.equal((await store.saveValues("production", ada, created.id, { places: [], statuses: [], trades: [], companies: [] })).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const loaded = await store.projectFor("production", created.id, ada);
  const finish = answerFromPlans([loaded!], "What is the finish date?", []);
  assert.equal(finish.lead, "The project finishes Mar 2, 2027.");
  assert.equal(finish.sourceLine, "Primavera P6 · Dec 6, 2026");
  const when = answerFromPlans([loaded!], "When does the project finish?", []);
  assert.equal(when.lead, "The project finishes Mar 2, 2027.");
  const critical = answerFromPlans([loaded!], "What is the critical path?", []);
  assert.equal(critical.lead, "2 activities are on the critical path.");
  assert.deepEqual(
    critical.list.map((row) => row.title),
    ["Electrical set", "Wall track"],
  );
  assert.equal(critical.lead.includes("85"), false);
  const both = answerFromPlans([loaded!], "Which trade is furthest behind, and what is the finish date?", []);
  assert.match(both.rest, /The project finishes Mar 2, 2027/);
  assert.equal(/schedule finish date is not loaded/i.test(`${both.lead} ${both.rest}`), false);
});

test("the saved demo schedule reads 2697 activities when that file is present", () => {
  const saved = "/cursor/stores/bc-82df29ec-8c4f-4126-a3a5-efef9e087ac4/docs/DataCenterDemo2025_P6_Schedule.xer";
  let bytes: Buffer;
  try {
    bytes = readFileSync(saved);
  } catch {
    return;
  }
  const table = readTable("DataCenterDemo2025_P6_Schedule.xer", bytes, "mdy");
  assert.equal("code" in table, false);
  if ("code" in table) return;
  assert.equal(table.rows.length, 2697);
  assert.equal(table.exportDate, "2026-12-06");
  assert.equal(table.rows[0][14], "2027-03-02");
  const draft: ImportDraft = {
    datasetName: "Primavera P6",
    preset: "p6-schedule",
    fileName: "DataCenterDemo2025_P6_Schedule.xer",
    sheetName: table.sheetName,
    exportDate: table.exportDate || "",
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
  const review = reviewImport(project(), draft, null);
  const schedule = scheduleReview(review.records);
  assert.equal(review.items, 2697);
  assert.equal(schedule.dataDate, "2026-12-06");
  assert.equal(schedule.scheduledFinish, "2027-03-02");
  assert.equal(schedule.critical, 16);
  const job = project();
  draft.valuesConfirmed = false;
  assert.equal(valueRows(draft, job, null, "trades").length > 0, true);
  assert.equal(valueRows(draft, job, null, "companies").length, 9);
  assert.equal(valueRows(draft, job, null, "places").length > 0, true);
});
