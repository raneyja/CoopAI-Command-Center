import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { columnsFor, reviewImport } from "../lib/import";
import { noticeText } from "../lib/notices";
import { PRESETS } from "../lib/presets";
import type { Dataset, ImportDraft, Person, Project } from "../lib/types";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const banned = ["catalog", "lookup", "partial", "register", "field", "publication", "not established"];

const dir = mkdtempSync(path.join(tmpdir(), "coopai-presets-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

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
    companies: ["Northline"],
    questions: [],
    datasets: [],
    draft: null,
  };
}

function file(preset: ImportDraft["preset"], headers: string[], rows: string[][]): ImportDraft {
  return {
    datasetName: preset === "procore-punch" ? "Procore punch" : "List",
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

test("punch is open unless the file says closed, and an RFI is open only when it says open", () => {
  const headers = ["#", "Status", "Title"];
  const punch = reviewImport(
    project(),
    file("procore-punch", headers, [
      ["1", "Work Required", "Door"],
      ["2", "Closed", "Paint"],
      ["3", "Draft", "Sign"],
      ["4", "Initiated", "Tile"],
      ["5", "Ready for Review", "Glass"],
      ["6", "Not Accepted", "Floor"],
      ["7", "Ready to Close", "Ceiling"],
    ]),
    null,
  );
  const meaning = (key: string) => punch.records.find((record) => record.key === key)?.meaning;
  assert.equal(meaning("1"), "open");
  assert.equal(meaning("2"), "closed");
  assert.equal(meaning("3"), "open");
  assert.equal(meaning("4"), "open");
  assert.equal(meaning("5"), "open");
  assert.equal(meaning("6"), "open");
  assert.equal(meaning("7"), "open");
  assert.equal(punch.open, 6);

  const rfi = reviewImport(
    project(),
    file("procore-rfi", ["Number", "Status", "Subject"], [
      ["1", "Open", "Missing spec"],
      ["2", "Work Required", "Door"],
      ["3", "Closed", "Paint"],
    ]),
    null,
  );
  assert.equal(rfi.records.find((record) => record.key === "1")?.meaning, "open");
  assert.equal(rfi.records.find((record) => record.key === "2")?.meaning, "unknown");
  assert.equal(rfi.records.find((record) => record.key === "3")?.meaning, "closed");
  assert.equal(rfi.open, 1);
});

test("a saved status choice wins, and confirming values does not invent an open punch item", () => {
  const headers = ["#", "Status"];
  const draft = file("procore-punch", headers, [["1", "Work Required"]]);
  const saved: Dataset = {
    id: "set",
    name: "Procore punch",
    preset: "procore-punch",
    dateOrder: "mdy",
    columns: [
      { header: "#", use: "number" },
      { header: "Status", use: "status" },
    ],
    places: [],
    statuses: [{ raw: "Work Required", to: "closed" }],
    trades: [],
    companies: [],
    versions: [],
    rejections: [],
  };
  const kept = reviewImport(project(), draft, saved);
  assert.equal(kept.records[0]?.meaning, "closed");

  draft.valuesConfirmed = true;
  const chosen = reviewImport(project(), draft, null);
  assert.equal(chosen.records[0]?.meaning, "unknown");
});

test("ACC issue type and CxAlloy discipline are not a trade, and a person is not a company", () => {
  const acc = columnsFor(
    ["ID", "Title", "Status", "Type", "Category", "Issue Type", "Assigned to", "Company", "Created on", "Extra"],
    null,
    "acc-issues",
  );
  assert.equal(acc.find((column) => column.header === "ID")?.use, "number");
  assert.equal(acc.find((column) => column.header === "Type")?.use, "skip");
  assert.equal(acc.find((column) => column.header === "Category")?.use, "skip");
  assert.equal(acc.find((column) => column.header === "Issue Type")?.use, "");
  assert.equal(acc.find((column) => column.header === "Assigned to")?.use, "ball");
  assert.equal(acc.find((column) => column.header === "Company")?.use, "company");
  assert.equal(acc.find((column) => column.header === "Created on")?.use, "created");
  assert.equal(acc.find((column) => column.header === "Extra")?.use, "");

  const cx = columnsFor(["Issue Number", "Status", "Discipline", "Punch Item Manager"], null, "cxalloy-issues");
  assert.equal(cx.find((column) => column.header === "Issue Number")?.use, "number");
  assert.equal(cx.find((column) => column.header === "Discipline")?.use, "");
  assert.equal(cx.find((column) => column.header === "Punch Item Manager")?.use, "");

  const plain = columnsFor(["ID", "Status"], null, "");
  assert.equal(plain.find((column) => column.header === "ID")?.use, "");

  const accStatus = reviewImport(
    project(),
    file("acc-issues", ["ID", "Status"], [
      ["A-1", "Open"],
      ["A-2", "In Review"],
      ["A-3", "In Progress"],
    ]),
    null,
  );
  assert.equal(accStatus.records.find((record) => record.key === "A-1")?.meaning, "open");
  assert.equal(accStatus.records.find((record) => record.key === "A-2")?.meaning, "open");
  assert.equal(accStatus.records.find((record) => record.key === "A-3")?.meaning, "unknown");
});

test("a preset file is labeled before it is accepted, and the next file keeps that preset", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = (await store.createProjectRecord("production", {
    name: "Preset job",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  }));
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const punch = file("procore-punch", ["#", "Status", "Trade"], [
    ["1", "Work Required", "Electrical"],
    ["2", "Closed", "Electrical"],
  ]);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, punch)).ok, true);
  const unlabeled = (await store.acceptImport("production", ada, created.id));
  assert.equal(unlabeled.ok, false);
  if (!unlabeled.ok) assert.equal(unlabeled.code, "need-label");
  assert.equal((await store.acceptImport("production", ada, created.id, { oneTrade: true })).ok, true);

  const acc = file("acc-issues", ["ID", "Status"], [
    ["9", "Open"],
  ]);
  acc.datasetName = "ACC issues";
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, acc)).ok, true);
  const needsScope = (await store.acceptImport("production", ada, created.id, { oneTrade: true }));
  assert.equal(needsScope.ok, false);
  if (!needsScope.ok) assert.equal(needsScope.code, "need-label");
  assert.equal((await store.acceptImport("production", ada, created.id, { scope: "capped", oneTrade: true })).ok, true);

  const other = file("", ["Item #", "Status", "Trade"], [["3", "Open", "Electrical"]]);
  other.datasetName = "Other file";
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, other)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);

  const again = file("procore-punch", ["#", "Status", "Trade"], [["4", "Ready for Review", "Electrical"]]);
  again.exportDate = "2026-12-16";
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, again)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id, { oneTrade: true })).ok, true);

  const loaded = (await store.projectFor("production", created.id, ada));
  const punchSet = loaded?.datasets.find((item) => item.name === "Procore punch");
  const accSet = loaded?.datasets.find((item) => item.name === "ACC issues");
  assert.equal(punchSet?.preset, "procore-punch");
  assert.equal(punchSet?.versions.find((version) => version.current)?.label, "One trade");
  assert.equal(punchSet?.versions.find((version) => version.current)?.records[0]?.meaning, "open");
  assert.equal(accSet?.preset, "acc-issues");
  assert.equal(accSet?.versions[0]?.label, "Capped or filtered · One trade");
  assert.equal(loaded?.datasets.find((item) => item.name === "Other file")?.versions[0]?.label, "");

  const sentences = [
    noticeText({ n: "need-label" }),
    ...PRESETS.flatMap((preset) => [preset.blurb, ...preset.steps]),
    "This file is one trade.",
    "Is this the full issue list?",
    "Capped or filtered",
  ];
  for (const sentence of sentences) {
    for (const word of banned) assert.equal(sentence.toLowerCase().includes(word), false, sentence);
  }
});
