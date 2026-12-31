import assert from "node:assert/strict";
import test from "node:test";
import { groupSources, sortSources, toolName, uploadStamp, type SourceRow } from "../lib/sources";
import type { Dataset } from "../lib/types";

function dataset(id: string, name: string, preset: Dataset["preset"]): Dataset {
  return {
    id,
    name,
    preset,
    dateOrder: "mdy",
    columns: [],
    places: [],
    statuses: [],
    trades: [],
    companies: [],
    versions: [],
    rejections: [],
  };
}

function row(id: string, name: string, acceptedAt: string): SourceRow {
  return { id, name, count: 1, acceptedAt, exportDate: acceptedAt.slice(0, 10), state: "current" };
}

test("Procore RFIs and Procore punch sit in the Procore group", () => {
  assert.equal(toolName("procore-rfi"), "Procore");
  assert.equal(toolName("procore-punch"), "Procore");
  assert.equal(toolName("acc-issues"), "ACC");
  assert.equal(toolName("doxel-progress"), "Doxel");
  assert.equal(toolName("p6-schedule"), "Primavera P6");
  assert.equal(toolName("cxalloy-issues"), "CxAlloy");
  assert.equal(toolName(""), "Other");
});

test("Sources groups accepted files by tool, recent at the top", () => {
  const datasets = [
    dataset("rfi", "Procore RFIs", "procore-rfi"),
    dataset("punch", "Procore punch", "procore-punch"),
    dataset("acc", "ACC issues", "acc-issues"),
    dataset("doxel", "Doxel progress", "doxel-progress"),
  ];
  const groups = groupSources(datasets, [
    row("rfi", "Procore RFIs", "2026-12-20T15:00:00.000Z"),
    row("punch", "Procore punch", "2026-12-21T15:00:00.000Z"),
    row("acc", "ACC issues", "2026-12-22T15:00:00.000Z"),
    row("doxel", "Doxel progress", "2026-12-19T15:00:00.000Z"),
  ]);
  assert.deepEqual(
    groups.map((group) => group.tool),
    ["Procore", "ACC", "Doxel"],
  );
  assert.deepEqual(
    groups[0]?.rows.map((item) => item.name),
    ["Procore punch", "Procore RFIs"],
  );
  assert.deepEqual(
    sortSources(groups[0]?.rows ?? [], "bottom").map((item) => item.name),
    ["Procore RFIs", "Procore punch"],
  );
});

test("upload date and time use the project time zone", () => {
  assert.deepEqual(uploadStamp("2026-12-22T18:30:00.000Z", "America/Chicago"), {
    day: "Dec 22, 2026",
    time: "12:30 PM",
  });
  assert.deepEqual(uploadStamp("2026-12-23T05:30:00.000Z", "America/Chicago"), {
    day: "Dec 22, 2026",
    time: "11:30 PM",
  });
});
