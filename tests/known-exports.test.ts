import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { columnsFor, reviewImport } from "../lib/import";
import { readTable } from "../lib/sheet";
import type { ImportDraft, Project } from "../lib/types";

const fixtures = path.join(import.meta.dirname, "fixtures");

function project(): Project {
  return {
    id: "job",
    name: "Job",
    owner: "Ada",
    timeZone: "America/Chicago",
    structureId: "hall",
    ranks: ["Hall"],
    locations: [],
    members: [],
    trades: [],
    companies: [],
    questions: [],
    datasets: [],
    draft: null,
  };
}

function draft(preset: ImportDraft["preset"], table: { sheetName: string; headers: string[]; rows: string[][] }, fileName: string): ImportDraft {
  return {
    datasetName: fileName,
    preset,
    fileName,
    sheetName: table.sheetName,
    exportDate: "2026-12-15",
    dateOrder: "mdy",
    headers: table.headers,
    rows: table.rows,
    columns: columnsFor(table.headers, null, preset),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

test("the three known exports ask for no column choices", () => {
  const rfiTable = readTable("rfi_list.csv", readFileSync(path.join(fixtures, "rfi_list.csv")), "mdy");
  const punchTable = readTable("punch_list.csv", readFileSync(path.join(fixtures, "punch_list.csv")), "mdy");
  const issuesTable = readTable("issue-summary.xlsx", readFileSync(path.join(fixtures, "issue-summary.xlsx")), "mdy", "Issues");
  const cover = readTable("issue-summary.xlsx", readFileSync(path.join(fixtures, "issue-summary.xlsx")), "mdy");
  assert.equal("code" in rfiTable, false);
  assert.equal("code" in punchTable, false);
  assert.equal("code" in issuesTable, false);
  assert.equal("code" in cover, false);
  if ("code" in rfiTable || "code" in punchTable || "code" in issuesTable || "code" in cover) return;

  assert.equal(issuesTable.sheetName, "Issues");
  assert.notEqual(issuesTable.headers[0], cover.headers[0]);

  const rfi = draft("procore-rfi", rfiTable, "rfi_list.csv");
  const punch = draft("procore-punch", punchTable, "punch_list.csv");
  const issues = draft("acc-issues", issuesTable, "issue-summary.xlsx");
  for (const file of [rfi, punch, issues]) {
    assert.equal(file.columns.some((column) => column.use === ""), false, file.fileName);
  }
  assert.equal(rfi.columns.filter((column) => column.use !== "skip").length, 9);
  assert.equal(rfi.columns.filter((column) => column.use === "skip").length, 11);
  assert.equal(punch.columns.filter((column) => column.use !== "skip").length, 10);
  assert.equal(issues.columns.filter((column) => column.use !== "skip").length, 8);

  assert.equal(rfi.columns.find((column) => column.header === "Number")?.use, "number");
  assert.equal(rfi.columns.find((column) => column.header === "Assigned Id")?.use, "skip");
  assert.equal(punch.columns.find((column) => column.header === "#")?.use, "number");
  assert.equal(punch.columns.find((column) => column.header === "Date Resolved")?.use, "skip");
  assert.equal(issues.columns.find((column) => column.header === "ID")?.use, "number");
  assert.equal(issues.columns.find((column) => column.header === "Category")?.use, "skip");
  assert.equal(issues.columns.find((column) => column.header === "Type")?.use, "skip");

  const rfiReview = reviewImport(project(), rfi, null);
  assert.equal(rfiReview.records.filter((record) => record.meaning === "open").length, 1);
  assert.equal(rfiReview.records.filter((record) => record.statusRaw === "Draft" && record.meaning === "open").length, 0);
  assert.equal(rfiReview.records.find((record) => record.statusRaw === "Closed")?.meaning, "closed");

  const punchReview = reviewImport(project(), punch, null);
  assert.equal(punchReview.records.filter((record) => record.meaning === "open").length, punch.rows.length - 1);
  assert.equal(punchReview.records.find((record) => record.statusRaw === "Closed")?.meaning, "closed");
  for (const status of ["Initiated", "Work Required", "Ready for Review"]) {
    assert.equal(punchReview.records.find((record) => record.statusRaw === status)?.meaning, "open");
  }

  const issueReview = reviewImport(project(), issues, null);
  assert.equal(issueReview.records.find((record) => record.statusRaw === "Open")?.meaning, "open");
  assert.equal(issueReview.records.find((record) => record.statusRaw === "In Review")?.meaning, "open");
  assert.equal(issueReview.records.find((record) => record.statusRaw === "Closed")?.meaning, "closed");
});
