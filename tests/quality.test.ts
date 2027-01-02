import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { columnsFor } from "../lib/import";
import { noticeText } from "../lib/notices";
import { historyRows, qualityReport, sourceState, sourceStateLabel } from "../lib/quality";
import type { Dataset, ImportDraft, ImportRecord, Person } from "../lib/types";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const banned = ["catalog", "lookup", "partial", "register", "field", "publication", "not established"];
const dir = mkdtempSync(path.join(tmpdir(), "coopai-quality-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

function record(patch: Partial<ImportRecord>): ImportRecord {
  return {
    key: "1",
    title: "Item",
    statusRaw: "Open",
    meaning: "open",
    locationRaw: "Hall B",
    placeId: "hall",
    tradeRaw: "",
    trade: null,
    companyRaw: "",
    company: null,
    ball: "Ada",
    due: "2026-12-01",
    dueRaw: "12/01/2026",
    created: null,
    createdRaw: "",
    closed: null,
    closedRaw: "",
    conflicts: [],
    originals: [],
    ...patch,
  };
}

test("history keeps the current import, older ones, and a rejected file", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = (await store.createProjectRecord("production", {
    name: "Quality job",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  }));
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const headers = ["#", "Status", "Location"];
  const first: ImportDraft = {
    datasetName: "Punch",
    preset: "",
    fileName: "punch_2026-12-01.csv",
    sheetName: "CSV",
    exportDate: "2026-12-01",
    dateOrder: "mdy",
    headers,
    rows: [["1", "Open", "Hall"]],
    columns: columnsFor(headers, null),
    valuesConfirmed: true,
    places: [],
    statuses: [{ raw: "Open", to: "open" }],
    trades: [],
    companies: [],
  };
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, first)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const second = { ...first, exportDate: "2026-12-10", fileName: "punch_2026-12-10.csv", rows: [["1", "Open", "Hall"], ["2", "Open", "Mezz"]] };
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, second)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const broken = { ...first, exportDate: "2026-12-12", headers: ["#", "Title"], rows: [["3", "No status"]], columns: columnsFor(["#", "Title"], null) };
  const rejected = (await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, broken));
  assert.equal(rejected.ok, false);
  if (!rejected.ok) assert.equal(rejected.code, "rejected-file");
  const project = (await store.projectFor("production", created.id, ada));
  const dataset = project?.datasets[0];
  assert.ok(dataset);
  const rows = historyRows(dataset);
  assert.equal(rows[0]?.kind, "rejected");
  assert.match(rows[0]?.reason ?? "", /Status/);
  assert.equal(rows.find((row) => row.exportDate === "2026-12-10")?.kind, "current");
  assert.equal(rows.find((row) => row.exportDate === "2026-12-01")?.kind, "history");
  assert.equal(dataset.versions.find((version) => version.exportDate === "2026-12-01")?.records.length, 1);
  assert.equal(sourceState(dataset, "2026-12-15"), "review");
  const fresh: Dataset = {
    ...dataset,
    versions: dataset.versions.map((version) => ({
      ...version,
      records: version.records.map((item) => ({ ...item, locationRaw: "Hall", placeId: "hall" })),
    })),
  };
  assert.equal(sourceState(fresh, "2026-12-15"), "current");
  assert.equal(sourceState(fresh, "2027-02-01"), "old");
  assert.equal(sourceStateLabel("old"), "21 days old");
  const sentence = noticeText({ n: "rejected-file", name: "Status" });
  for (const word of banned) assert.equal(sentence.toLowerCase().includes(word), false, sentence);
});

test("quality counts blanks and an unmatched location without banned words", () => {
  const report = qualityReport([
    record({}),
    record({ key: "2", locationRaw: "Mezz", placeId: null, due: null, dueRaw: "", ball: "" }),
  ]);
  const location = report.rows.find((row) => row.label === "Location");
  assert.equal(location?.percent, 50);
  assert.equal(location?.pill, "Incomplete");
  assert.equal(location?.note, "1 item is blank or incomplete.");
  const due = report.rows.find((row) => row.label === "Due date");
  assert.equal(due?.pill, "Incomplete");
  assert.equal(due?.note, "1 item is blank or incomplete.");
  const status = report.rows.find((row) => row.label === "Status");
  assert.equal(status?.pill, "Complete");
  assert.equal(status?.note, "");
  const lines = report.effects.join(" ");
  assert.match(lines, /1 item has a location that is not matched/);
  assert.match(lines, /overdue counts leave it out/);
  for (const word of banned) assert.equal(lines.toLowerCase().includes(word), false, lines);
});
