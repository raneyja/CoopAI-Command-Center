import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { columnsFor } from "../lib/import";
import { describeProjects, queryProgress, queryRecords, querySchedule, recordsByKeys } from "../lib/metrics";
import type { ImportDraft, Person } from "../lib/types";
import { loadDemo } from "./load-demo";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-metrics-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

function draft(preset: ImportDraft["preset"], name: string, headers: string[], rows: string[][], exportDate: string): ImportDraft {
  return {
    datasetName: name,
    preset,
    fileName: `${name}.csv`,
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

test("the demo metrics match the known counts, progress, and schedule dates", async () => {
  const project = await loadDemo();
  const described = describeProjects([project]);
  assert.equal(described.sources.some((source) => source.preset === "procore-rfi"), true);
  assert.equal(described.places.includes("Hall B"), true);
  assert.equal(described.trades.includes("Electrical"), true);

  const rfis = queryRecords([project], { sources: ["procore-rfi"], status: "open" });
  assert.equal(rfis.ok, true);
  if (!rfis.ok) return;
  assert.equal(rfis.total, 1);

  const punch = queryRecords([project], { sources: ["procore-punch"], status: "open" });
  assert.equal(punch.ok, true);
  if (!punch.ok) return;
  assert.equal(punch.total, 9);

  const acc = queryRecords([project], { sources: ["acc-issues"], status: "open" });
  assert.equal(acc.ok, true);
  if (!acc.ok) return;
  assert.equal(acc.total, 29);

  const hallB = queryRecords([project], { sources: ["acc-issues"], status: "open", places: ["Hall B"] });
  assert.equal(hallB.ok, true);
  if (!hallB.ok) return;
  assert.equal(hallB.total, 17);
  assert.equal(hallB.rows.every((row) => /Hall B/.test(row.place)), true);

  const electrical = queryProgress([project], { trades: ["Electrical"] });
  assert.equal(electrical.ok, true);
  if (!electrical.ok) return;
  assert.equal(electrical.rows.length, 1);
  assert.equal(electrical.rows[0]?.installedPct, 86.5);
  assert.equal(electrical.rows[0]?.plannedPct, 100);
  assert.equal(electrical.rows[0]?.days, -19);

  const behind = queryProgress([project], { groupBy: "trade", sort: "behind" });
  assert.equal(behind.ok, true);
  if (!behind.ok) return;
  assert.equal(behind.rows[0]?.label, "Stair");
  assert.equal(behind.rows[0]?.days, -85);
  assert.equal(behind.rows[0]?.installedPct, 31.5);

  const electricalFinish = querySchedule([project], { trades: ["Electrical"] });
  assert.equal(electricalFinish.ok, true);
  if (!electricalFinish.ok) return;
  assert.equal(electricalFinish.finish, "2027-01-21");

  const projectFinish = querySchedule([project]);
  assert.equal(projectFinish.ok, true);
  if (!projectFinish.ok) return;
  assert.equal(projectFinish.finish, "2027-03-02");

  const critical = querySchedule([project], { critical: true });
  assert.equal(critical.ok, true);
  if (!critical.ok) return;
  assert.equal(critical.total, 16);

  const reopen = recordsByKeys([project], { keys: rfis.keys, sources: ["procore-rfi"] });
  assert.equal(reopen.ok, true);
  if (!reopen.ok) return;
  assert.equal(reopen.total, 1);
  assert.equal(reopen.rows[0]?.key, rfis.keys[0]);
  assert.equal(reopen.rows[0]?.preset, "procore-rfi");
});

test("metrics group, exclude, and keep several places without widening the result", async () => {
  const project = await loadDemo();

  const grouped = queryRecords([project], { sources: ["acc-issues"], status: "open", groupBy: "place" });
  assert.equal(grouped.ok, true);
  if (!grouped.ok) return;
  assert.equal(grouped.groups.length > 1, true);
  assert.equal(grouped.groups.reduce((sum, row) => sum + row.count, 0) + grouped.ungrouped, 29);

  const places = queryRecords([project], { sources: ["procore-punch"], status: "open", places: ["Floor 1", "Floor 3"] });
  assert.equal(places.ok, true);
  if (!places.ok) return;
  assert.equal(places.total, 5);
  assert.equal(places.rows.every((row) => /Floor 1|Floor 3/.test(row.place)), true);

  const others = querySchedule([project], { trades: { exclude: ["Electrical"] }, groupBy: "trade" });
  assert.equal(others.ok, true);
  if (!others.ok) return;
  assert.equal(others.groups.length > 1, true);
  assert.equal(others.groups.every((row) => row.label !== "Electrical"), true);

  const otherProgress = queryProgress([project], { trades: { exclude: ["Electrical"] }, groupBy: "trade" });
  assert.equal(otherProgress.ok, true);
  if (!otherProgress.ok) return;
  assert.equal(otherProgress.rows.every((row) => row.label !== "Electrical"), true);
});

test("progress and schedule honor exclude and status filters", async () => {
  const project = await loadDemo();

  const withoutElectrical = queryProgress([project], { trades: { exclude: ["Electrical"] } });
  assert.equal(withoutElectrical.ok, false);
  if (withoutElectrical.ok) return;
  assert.equal(withoutElectrical.code, "no-data");
  assert.equal(withoutElectrical.choices.includes("trade"), true);

  const withoutFloor = queryProgress([project], { places: { exclude: ["Floor 1"] } });
  assert.equal(withoutFloor.ok, false);
  if (withoutFloor.ok) return;
  assert.equal(withoutFloor.code, "no-data");

  const electricalWithoutFloor = queryProgress([project], { trades: ["Electrical"], places: { exclude: ["Floor 1"] } });
  assert.equal(electricalWithoutFloor.ok, false);
  if (electricalWithoutFloor.ok) return;
  assert.equal(electricalWithoutFloor.code, "no-data");

  const projectGroup = queryProgress([project], { trades: ["Electrical"], groupBy: "project" });
  assert.equal(projectGroup.ok, true);
  if (!projectGroup.ok) return;
  assert.equal(projectGroup.rows.some((row) => row.installedPct === 98.5), false);

  const tradeGroup = queryProgress([project], { places: { exclude: ["Floor 1"] }, groupBy: "trade" });
  assert.equal(tradeGroup.ok, false);
  if (tradeGroup.ok) return;
  assert.equal(tradeGroup.code, "no-data");

  const severalTrades = queryProgress([project], { trades: ["Electrical", "Stair"], groupBy: "trade" });
  assert.equal(severalTrades.ok, true);
  if (!severalTrades.ok) return;
  assert.deepEqual(severalTrades.rows.map((row) => row.label).sort(), ["Electrical", "Stair"]);

  const otherFinish = querySchedule([project], { trades: { exclude: ["Electrical"] } });
  assert.equal(otherFinish.ok, true);
  if (!otherFinish.ok) return;
  assert.equal(otherFinish.finish, otherFinish.rows.map((row) => row.finish).filter(Boolean).sort().at(-1));
  assert.equal(otherFinish.rows.some((row) => row.trade === "Electrical"), false);
  assert.equal(otherFinish.total > 0, true);
  assert.deepEqual(otherFinish.filters.trades.exclude, ["Electrical"]);

  const openFinish = querySchedule([project], { status: "open" });
  assert.equal(openFinish.ok, true);
  if (!openFinish.ok) return;
  assert.equal(openFinish.finish, openFinish.rows.map((row) => row.finish).filter(Boolean).sort().at(-1));
  assert.deepEqual(openFinish.filters.status.include, ["open"]);

  const notClosed = queryRecords([project], { sources: ["procore-punch"], status: { exclude: ["closed"] } });
  assert.equal(notClosed.ok, true);
  if (!notClosed.ok) return;
  assert.deepEqual(notClosed.filters.status.exclude, ["closed"]);
  assert.equal(notClosed.rows.every((row) => row.meaning !== "closed"), true);

  const notCritical = querySchedule([project], { critical: false });
  assert.equal(notCritical.ok, true);
  if (!notCritical.ok) return;
  assert.equal(notCritical.filters.critical, false);
  assert.equal(notCritical.rows.every((row) => row.critical === false), true);
});

test("metrics return typed errors for an unknown name and a missing source", async () => {
  const project = await loadDemo();

  const missing = queryRecords([project], { status: "open" });
  assert.equal(missing.ok, false);
  if (missing.ok) return;
  assert.equal(missing.code, "missing-source");
  assert.equal(missing.choices.includes("procore-rfi"), true);

  const unknownPlace = queryRecords([project], { sources: ["procore-punch"], status: "open", places: ["Moon Base"] });
  assert.equal(unknownPlace.ok, false);
  if (unknownPlace.ok) return;
  assert.equal(unknownPlace.code, "unknown-name");
  assert.equal(unknownPlace.filter, "places");
  assert.equal(unknownPlace.choices.includes("Hall B"), true);

  const unknownTrade = queryProgress([project], { trades: ["Masonry"] });
  assert.equal(unknownTrade.ok, false);
  if (unknownTrade.ok) return;
  assert.equal(unknownTrade.code, "unknown-name");
  assert.equal(unknownTrade.choices.includes("Electrical"), true);

  const noCx = queryRecords([project], { sources: ["cxalloy-issues"], status: "open" });
  assert.equal(noCx.ok, false);
  if (noCx.ok) return;
  assert.equal(noCx.code, "missing-source");

  const mixed = queryRecords([project], { sources: ["acc-issues", "cxalloy-issues"], status: "open" });
  assert.equal(mixed.ok, false);
  if (mixed.ok) return;
  assert.equal(mixed.code, "missing-source");
  assert.equal(mixed.name, "cxalloy-issues");

  const badGroup = queryRecords([project], { sources: ["procore-rfi"], groupBy: "trade" });
  assert.equal(badGroup.ok, true);
  const unsupported = querySchedule([project], { groupBy: "company" as "trade" });
  assert.equal(unsupported.ok, false);
  if (unsupported.ok) return;
  assert.equal(unsupported.code, "unsupported-filter");
});

test("a second project with different names uses the same metrics", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "West Clinic",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Wing C", rank: "Hall", parentId: "" })).ok, true);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Wing D", rank: "Hall", parentId: "" })).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "Plumbing")).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "HVAC")).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "companies", "North Co")).ok, true);

  const punch = draft("procore-punch", "Clinic punch", ["#", "Title", "Status", "Location", "Trade", "Assignee Company", "Due Date", "Date Created"], [
    ["1", "Valve", "Work Required", "Wing C", "Plumbing", "North Co", "12/01/2026", "11/01/2026"],
    ["2", "Sink", "Closed", "Wing D", "HVAC", "North Co", "12/20/2026", "11/02/2026"],
    ["3", "Tile", "Initiated", "Wing D", "Plumbing", "North Co", "12/20/2026", "12/01/2026"],
  ], "2026-12-15");
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, punch)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);

  const rfi = draft("procore-rfi", "Clinic RFIs", ["Number", "Subject", "Status", "Due Date"], [
    ["10", "Header", "Open", "12/10/2026"],
    ["11", "Pad", "Closed", "12/20/2026"],
    ["12", "Door", "Draft", "12/20/2026"],
  ], "2026-12-15");
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, rfi)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);

  const project = await store.projectFor("production", created.id, ada);
  assert.ok(project);

  const openPunch = queryRecords([project], { sources: ["procore-punch"], status: "open" });
  assert.equal(openPunch.ok, true);
  if (!openPunch.ok) return;
  assert.equal(openPunch.total, 2);
  assert.equal(openPunch.rows.every((row) => row.place.includes("Wing")), true);

  const wingC = queryRecords([project], { sources: ["procore-punch"], status: "open", places: ["Wing C"] });
  assert.equal(wingC.ok, true);
  if (!wingC.ok) return;
  assert.equal(wingC.total, 1);

  const openRfi = queryRecords([project], { sources: ["procore-rfi"], status: "open" });
  assert.equal(openRfi.ok, true);
  if (!openRfi.ok) return;
  assert.equal(openRfi.total, 1);

  const demoName = queryRecords([project], { sources: ["procore-punch"], status: "open", places: ["Hall B"] });
  assert.equal(demoName.ok, false);
  if (demoName.ok) return;
  assert.equal(demoName.code, "unknown-name");
  assert.equal(demoName.choices.includes("Wing C"), true);
  assert.equal(demoName.choices.includes("Hall B"), false);

  const described = describeProjects([project]);
  assert.equal(described.projects[0]?.name, "West Clinic");
  assert.equal(described.places.includes("Hall B"), false);
  assert.equal(described.trades.includes("Electrical"), false);
});
