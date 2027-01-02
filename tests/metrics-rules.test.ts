import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { columnsFor } from "../lib/import";
import {
  KEY_QUERY_FIELDS,
  PROGRESS_GROUPINGS,
  PROGRESS_QUERY_FIELDS,
  RECORD_GROUPINGS,
  RECORD_QUERY_FIELDS,
  SCHEDULE_GROUPINGS,
  SCHEDULE_QUERY_FIELDS,
  describeProjects,
  queryProgress,
  queryRecords,
  querySchedule,
  recordsByKeys,
} from "../lib/metrics";
import type { ImportDraft, Person, Project } from "../lib/types";
import { loadDemo } from "./load-demo";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-metrics-rules-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

type Names = {
  recordSource: string;
  otherSource: string;
  place: string;
  otherPlace: string;
  trade: string;
  otherTrade: string;
  company: string;
  project: string;
  category: string;
  floorTrade: string;
  floorCategory: string;
  missingPlace: string;
  missingTrade: string;
  scheduleTrade: string;
};

function typeFields(name: string) {
  const text = readFileSync(path.join(process.cwd(), "lib/metrics/types.ts"), "utf8");
  const block = text.match(new RegExp(`export type ${name} = \\{([\\s\\S]*?)\\n\\};`));
  assert.ok(block, name);
  return [...block[1].matchAll(/^\s+([A-Za-z]+)\??:/gm)].map((match) => match[1]!);
}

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

test("every query field is listed for the generated rule check", () => {
  assert.deepEqual(typeFields("RecordQuery").sort(), [...RECORD_QUERY_FIELDS].sort());
  assert.deepEqual(typeFields("ProgressQuery").sort(), [...PROGRESS_QUERY_FIELDS].sort());
  assert.deepEqual(typeFields("ScheduleQuery").sort(), [...SCHEDULE_QUERY_FIELDS].sort());
  assert.deepEqual(typeFields("KeyQuery").sort(), [...KEY_QUERY_FIELDS].sort());
});

test("the demo calculations apply every input, account for every row, and keep zero apart from no data", async () => {
  const project = await loadDemo();
  checkProject([project], {
    recordSource: "procore-punch",
    otherSource: "acc-issues",
    place: "Hall B",
    otherPlace: "Floor 1",
    trade: "Electrical",
    otherTrade: "Mechanical Duct",
    company: "Voltex Electric",
    project: project.name,
    category: "Conduit",
    floorTrade: "Stair",
    floorCategory: "Stair",
    missingPlace: "Moon Base",
    missingTrade: "Masonry",
    scheduleTrade: "Electrical",
  });
});

test("a second made-up project follows the same calculation rules", async () => {
  const project = await buildSecondProject();
  checkProject([project], {
    recordSource: "procore-punch",
    otherSource: "procore-rfi",
    place: "Wing C",
    otherPlace: "Wing D",
    trade: "Plumbing",
    otherTrade: "HVAC",
    company: "North Co",
    project: project.name,
    category: "Pipe",
    floorTrade: "Plumbing",
    floorCategory: "Pipe",
    missingPlace: "Hall B",
    missingTrade: "Masonry",
    scheduleTrade: "Electrical",
  });
});

function checkProject(projects: Project[], names: Names) {
  const coveredRecords = new Set<string>();
  const coveredProgress = new Set<string>();
  const coveredSchedule = new Set<string>();
  const coveredKeys = new Set<string>();

  const open = queryRecords(projects, { sources: [names.recordSource], status: "open" });
  assert.equal(open.ok, true);
  if (!open.ok) return;
  coveredRecords.add("sources");
  coveredRecords.add("status");
  assert.equal(open.rows.every((row) => row.meaning === "open"), true);

  const unknownField = queryRecords(projects, { sources: [names.recordSource], extra: true } as never);
  assert.equal(unknownField.ok, false);

  const unknownSort = queryRecords(projects, { sources: [names.recordSource], sort: "sideways" as "count" });
  assert.equal(unknownSort.ok, false);
  if (!unknownSort.ok) assert.equal(unknownSort.code, "unsupported-filter");

  const badLimit = queryRecords(projects, { sources: [names.recordSource], limit: 0 });
  assert.equal(badLimit.ok, false);

  const emptyPlaces = queryRecords(projects, { sources: [names.recordSource], places: [] });
  assert.equal(emptyPlaces.ok, false);

  const duplicate = queryRecords(projects, { sources: [names.recordSource, names.recordSource] });
  assert.equal(duplicate.ok, false);

  const placed = queryRecords(projects, { sources: [names.recordSource], status: "open", places: [names.place] });
  assert.equal(placed.ok, true);
  if (!placed.ok) return;
  coveredRecords.add("places");
  assert.equal(placed.total < open.total || placed.rows.every((row) => row.place.includes(names.place) || row.locationRaw.includes(names.place)), true);
  assert.equal(placed.rows.every((row) => row.place.includes(names.place) || row.locationRaw.includes(names.place) || row.place === ""), placed.total === 0 ? true : placed.rows.some((row) => row.place.includes(names.place) || row.locationRaw.includes(names.place)));

  const unknownPlace = queryRecords(projects, { sources: [names.recordSource], places: [names.missingPlace] });
  assert.equal(unknownPlace.ok, false);

  const traded = queryRecords(projects, { sources: [names.recordSource], status: "open", trades: [names.trade] });
  if (traded.ok) {
    coveredRecords.add("trades");
    assert.equal(traded.rows.every((row) => row.trade === names.trade), true);
    assert.equal(traded.total <= open.total, true);
  } else {
    const fallback = queryRecords(projects, { sources: [names.recordSource], status: "open", trades: [names.otherTrade] });
    assert.equal(fallback.ok, true);
    if (!fallback.ok) return;
    coveredRecords.add("trades");
    assert.equal(fallback.rows.every((row) => row.trade === names.otherTrade), true);
  }

  const knownCompanies = describeProjects(projects).companies;
  if (knownCompanies.length) {
    const company = queryRecords(projects, { sources: [names.recordSource], companies: [knownCompanies[0]!] });
    assert.equal(company.ok, true);
    if (!company.ok) return;
    coveredRecords.add("companies");
    assert.equal(company.rows.every((row) => row.company === knownCompanies[0]), true);
  } else {
    const company = queryRecords(projects, { sources: [names.recordSource], companies: [names.company] });
    assert.equal(company.ok, false);
    if (company.ok) return;
    assert.equal(company.code, "unknown-name");
    coveredRecords.add("companies");
  }

  const projectOnly = queryRecords(projects, { sources: [names.recordSource], projects: [names.project] });
  assert.equal(projectOnly.ok, true);
  if (!projectOnly.ok) return;
  coveredRecords.add("projects");
  assert.equal(projectOnly.rows.every((row) => row.projectName === names.project), true);
  assert.equal(projectOnly.sources.every((source) => source.projectName === names.project), true);

  const overdue = queryRecords(projects, { sources: [names.recordSource], status: "open", overdue: true });
  assert.equal(overdue.ok, true);
  if (!overdue.ok) return;
  coveredRecords.add("overdue");
  assert.equal(overdue.rows.every((row) => row.overdueDays !== null), true);
  const notOverdue = queryRecords(projects, { sources: [names.recordSource], status: "open", overdue: false });
  assert.equal(notOverdue.ok, true);
  if (!notOverdue.ok) return;
  assert.equal(notOverdue.rows.every((row) => row.overdueDays === null), true);
  assert.equal(overdue.total + notOverdue.total, open.total);

  const days = queryRecords(projects, { sources: [names.recordSource], status: "open", daysOpenGreaterThan: 0 });
  assert.equal(days.ok, true);
  if (!days.ok) return;
  coveredRecords.add("daysOpenGreaterThan");
  assert.equal(days.rows.every((row) => (row.daysOpen ?? 0) > 0), true);
  const badDays = queryRecords(projects, { sources: [names.recordSource], daysOpenGreaterThan: -1 });
  assert.equal(badDays.ok, false);

  const oldest = queryRecords(projects, { sources: [names.recordSource], status: "open", sort: "oldest" });
  assert.equal(oldest.ok, true);
  if (!oldest.ok) return;
  coveredRecords.add("sort");
  const created = oldest.rows.map((row) => row.created || "9999");
  assert.deepEqual(created, [...created].sort());

  const limited = queryRecords(projects, { sources: [names.recordSource], status: "open", limit: 1 });
  assert.equal(limited.ok, true);
  if (!limited.ok) return;
  coveredRecords.add("limit");
  assert.equal(limited.rows.length, Math.min(1, open.total));
  assert.equal(limited.total, open.total);
  assert.equal(limited.rows.length + limited.leftOut, limited.total);

  const dueRange = queryRecords(projects, { sources: [names.recordSource], due: { to: "2026-12-01" }, created: { from: "2026-01-01" } });
  assert.equal(dueRange.ok, true);
  if (!dueRange.ok) return;
  coveredRecords.add("due");
  coveredRecords.add("created");
  assert.equal(dueRange.rows.every((row) => row.due <= "2026-12-01" && row.created >= "2026-01-01"), true);

  const holder = describeProjects(projects).ball[0];
  const held = queryRecords(projects, { sources: [names.recordSource], ball: [holder ?? "Nobody"] });
  coveredRecords.add("ball");
  if (held.ok) assert.equal(held.rows.every((row) => row.ball.trim() === holder), true);

  const standIn = queryRecords(projects, { sources: [names.recordSource], status: "open", groupBy: "company", holderForCompany: true });
  assert.equal(standIn.ok, true);
  if (!standIn.ok) return;
  coveredRecords.add("holderForCompany");
  assert.equal(standIn.filters.holderForCompany, true);
  const expected = open.rows.map((row) => row.company || row.ball.trim()).sort();
  assert.deepEqual(standIn.rows.map((row) => row.company).sort(), expected);
  assert.equal(standIn.holderUsed ?? 0, open.rows.filter((row) => !row.company && row.ball.trim()).length);
  assert.equal(queryRecords(projects, { sources: [names.recordSource], holderForCompany: "yes" as never }).ok, false);

  const trend = queryRecords(projects, { sources: [names.recordSource], status: "open", trend: true });
  assert.equal(trend.ok, true);
  if (!trend.ok) return;
  coveredRecords.add("trend");
  assert.equal(trend.trend.length > 0, true);

  for (const groupBy of ["", ...RECORD_GROUPINGS]) {
    const grouped = queryRecords(projects, { sources: [names.recordSource], status: "open", groupBy: groupBy as "trade" });
    assert.equal(grouped.ok, true);
    if (!grouped.ok) return;
    coveredRecords.add("groupBy");
    if (!groupBy) {
      assert.equal(grouped.groups.length, 0);
      continue;
    }
    assert.equal(grouped.groups.reduce((sum, row) => sum + row.count, 0) + grouped.ungrouped + grouped.rowsInGroupsLeftOut, grouped.total);
    const limitedGroups = queryRecords(projects, { sources: [names.recordSource], status: "open", groupBy: groupBy as "trade", limit: 1, sort: "count" });
    assert.equal(limitedGroups.ok, true);
    if (!limitedGroups.ok) return;
    assert.equal(limitedGroups.groups.length, Math.min(1, grouped.groups.length));
    assert.equal(grouped.groupsLeftOut, 0);
    assert.equal(
      limitedGroups.groups.reduce((sum, row) => sum + row.count, 0) + limitedGroups.ungrouped + limitedGroups.rowsInGroupsLeftOut,
      limitedGroups.total,
    );
    assert.equal(limitedGroups.groupsLeftOut, Math.max(0, grouped.groups.length - 1));
    for (const field of RECORD_QUERY_FIELDS) {
      if (field === "groupBy" || field === "sources" || field === "status") continue;
      const crossed = queryRecords(projects, {
        sources: [names.recordSource],
        status: "open",
        groupBy: groupBy as "trade",
        ...(field === "places" ? { places: [names.place] } : {}),
        ...(field === "trades" && traded.ok ? { trades: [names.trade] } : {}),
        ...(field === "companies" && knownCompanies[0] ? { companies: [knownCompanies[0]] } : {}),
        ...(field === "projects" ? { projects: [names.project] } : {}),
        ...(field === "overdue" ? { overdue: true } : {}),
        ...(field === "daysOpenGreaterThan" ? { daysOpenGreaterThan: 0 } : {}),
        ...(field === "sort" ? { sort: "oldest" as const } : {}),
        ...(field === "limit" ? { limit: 1 } : {}),
        ...(field === "trend" ? { trend: true } : {}),
      });
      if (!crossed.ok) {
        assert.equal(["unknown-name", "unsupported-filter", "missing-source", "no-data"].includes(crossed.code), true);
        continue;
      }
      assert.equal(
        crossed.groups.reduce((sum, row) => sum + row.count, 0) + crossed.ungrouped + crossed.rowsInGroupsLeftOut,
        crossed.total,
      );
      if (field === "limit") assert.equal(crossed.groups.length <= 1, true);
    }
  }

  const missingSource = recordsByKeys(projects, { keys: open.keys.slice(0, 1), sources: [] });
  assert.equal(missingSource.ok, false);
  coveredKeys.add("sources");
  const keyed = recordsByKeys(projects, { keys: [...open.keys.slice(0, 1), "no-such-key"], sources: [names.recordSource] });
  assert.equal(keyed.ok, true);
  if (!keyed.ok) return;
  coveredKeys.add("keys");
  assert.equal(keyed.missingKeys.includes("no-such-key"), true);
  assert.equal(keyed.rows.every((row) => row.preset === names.recordSource), true);
  const unknownKeyField = recordsByKeys(projects, { keys: ["1"], sources: [names.recordSource], extra: 1 } as never);
  assert.equal(unknownKeyField.ok, false);

  const progress = queryProgress(projects, {});
  if (progress.ok) {
    const unknownProgress = queryProgress(projects, { extra: true } as never);
    assert.equal(unknownProgress.ok, false);
    const badProgressSort = queryProgress(projects, { sort: "sideways" as "behind" });
    assert.equal(badProgressSort.ok, false);
    const namedTrade = queryProgress(projects, { trades: [names.trade] });
    if (namedTrade.ok) {
      coveredProgress.add("trades");
      assert.equal(namedTrade.rows.every((row) => row.trade === names.trade || row.label === names.trade), true);
    }
    const unknownTrade = queryProgress(projects, { trades: [names.missingTrade] });
    assert.equal(unknownTrade.ok, false);

    const stairFloors = queryProgress(projects, { trades: [names.floorTrade], groupBy: "floor" });
    if (!stairFloors.ok) {
      assert.equal(stairFloors.code, "no-data");
      assert.equal(stairFloors.choices.includes(names.floorCategory) || stairFloors.choices.includes("floor"), true);
    }
    const stairCategoryFloors = queryProgress(projects, { trades: [names.floorTrade], categories: [names.floorCategory], groupBy: "floor" });
    if (stairCategoryFloors.ok) {
      coveredProgress.add("categories");
      coveredProgress.add("groupBy");
      assert.equal(stairCategoryFloors.rows.length > 0, true);
    }

    const behind = queryProgress(projects, { groupBy: "trade", pace: "behind" });
    coveredProgress.add("pace");
    if (behind.ok) {
      assert.equal(behind.rows.every((row) => (row.days ?? 0) < 0), true);
    } else {
      assert.equal(behind.code, "no-data");
    }
    const aheadNone = queryProgress(projects, { trades: [names.trade], pace: "ahead" });
    if (aheadNone.ok) assert.equal(aheadNone.total === 0 || aheadNone.rows.every((row) => (row.days ?? 0) > 0), true);

    const sorted = queryProgress(projects, { groupBy: "trade", sort: "label" });
    if (sorted.ok) {
      coveredProgress.add("sort");
      const labels = sorted.rows.map((row) => row.label);
      assert.deepEqual(labels, [...labels].sort((a, b) => a.localeCompare(b)));
    }
    const limitedProgress = queryProgress(projects, { groupBy: "trade", limit: 1 });
    if (limitedProgress.ok) {
      coveredProgress.add("limit");
      assert.equal(limitedProgress.rows.length, 1);
      assert.equal(limitedProgress.rows.length + limitedProgress.rowsInGroupsLeftOut, limitedProgress.total);
    }
    const placedProgress = queryProgress(projects, { places: [names.otherPlace] });
    coveredProgress.add("places");
    if (placedProgress.ok) assert.equal(placedProgress.rows.length > 0, true);
    const projectProgress = queryProgress(projects, { projects: [names.project] });
    if (projectProgress.ok) {
      coveredProgress.add("projects");
      assert.equal(projectProgress.sources.every((source) => source.projectName === names.project), true);
    }

    for (const groupBy of ["", ...PROGRESS_GROUPINGS]) {
      const grouped = queryProgress(projects, { groupBy: groupBy as "trade" });
      coveredProgress.add("groupBy");
      if (!grouped.ok) {
        assert.equal(grouped.code, "no-data");
        assert.equal(grouped.choices.length > 0, true);
      }
      for (const field of PROGRESS_QUERY_FIELDS) {
        if (field === "groupBy") continue;
        const crossed = queryProgress(projects, {
          groupBy: groupBy as "trade",
          ...(field === "trades" ? { trades: [names.trade] } : {}),
          ...(field === "places" ? { places: [names.otherPlace] } : {}),
          ...(field === "categories" ? { categories: [names.category] } : {}),
          ...(field === "projects" ? { projects: [names.project] } : {}),
          ...(field === "pace" ? { pace: "behind" as const } : {}),
          ...(field === "sort" ? { sort: "label" as const } : {}),
          ...(field === "limit" ? { limit: 1 } : {}),
        });
        if (!crossed.ok) {
          assert.equal(["unknown-name", "unsupported-filter", "no-data", "missing-source"].includes(crossed.code), true);
          continue;
        }
        if (field === "limit") assert.equal(crossed.rows.length <= 1, true);
        else if (field === "pace") assert.equal(crossed.total === 0 || crossed.rows.every((row) => (row.days ?? 0) < 0), true);
        if (groupBy) assert.equal(crossed.rows.length + crossed.rowsInGroupsLeftOut, crossed.total);
        else assert.equal(crossed.rows.length + crossed.leftOut, crossed.total);
      }
    }
  }

  const schedule = querySchedule(projects, {});
  assert.equal(schedule.ok, true);
  if (!schedule.ok) return;
  const unknownSchedule = querySchedule(projects, { extra: true } as never);
  assert.equal(unknownSchedule.ok, false);
  const badScheduleSort = querySchedule(projects, { sort: "sideways" as "finish" });
  assert.equal(badScheduleSort.ok, false);

  const projectFinish = querySchedule(projects, { projects: [names.project] });
  assert.equal(projectFinish.ok, true);
  if (!projectFinish.ok) return;
  coveredSchedule.add("projects");
  assert.equal(projectFinish.finish, schedule.finish);
  assert.equal(projectFinish.sources.every((source) => source.projectName === names.project), true);

  const tradeFinish = querySchedule(projects, { trades: [names.scheduleTrade] });
  if (tradeFinish.ok) {
    coveredSchedule.add("trades");
    assert.equal(tradeFinish.rows.every((row) => row.trade === names.scheduleTrade), true);
    assert.equal(tradeFinish.finish === schedule.finish, false);
  }
  const unknownScheduleTrade = querySchedule(projects, { trades: [names.missingTrade] });
  assert.equal(unknownScheduleTrade.ok, false);

  const placeSchedule = querySchedule(projects, { places: [names.otherPlace] });
  if (placeSchedule.ok) {
    coveredSchedule.add("places");
    assert.equal(placeSchedule.total <= schedule.total, true);
  }

  const openSchedule = querySchedule(projects, { status: "open" });
  assert.equal(openSchedule.ok, true);
  if (!openSchedule.ok) return;
  coveredSchedule.add("status");
  assert.equal(openSchedule.rows.every((row) => row.meaning === "open"), true);

  const critical = querySchedule(projects, { critical: true });
  assert.equal(critical.ok, true);
  if (!critical.ok) return;
  coveredSchedule.add("critical");
  assert.equal(critical.rows.every((row) => row.critical), true);
  const notCritical = querySchedule(projects, { critical: false });
  assert.equal(notCritical.ok, true);
  if (!notCritical.ok) return;
  assert.equal(notCritical.rows.every((row) => row.critical === false), true);
  assert.equal(critical.total + notCritical.total, schedule.total);

  const atRisk = querySchedule(projects, { atRisk: true });
  assert.equal(atRisk.ok, true);
  if (!atRisk.ok) return;
  coveredSchedule.add("atRisk");
  assert.equal(atRisk.rows.every((row) => row.atRisk), true);
  const notAtRisk = querySchedule(projects, { atRisk: false });
  assert.equal(notAtRisk.ok, true);
  if (!notAtRisk.ok) return;
  assert.equal(atRisk.total + notAtRisk.total, schedule.total);

  const byFinish = querySchedule(projects, { sort: "finish" });
  assert.equal(byFinish.ok, true);
  if (!byFinish.ok) return;
  coveredSchedule.add("sort");
  const finishes = byFinish.rows.map((row) => row.finish || "");
  assert.deepEqual(finishes, [...finishes].sort((a, b) => b.localeCompare(a)));

  const firstKey = byFinish.rows[0]!.key;
  const byKey = querySchedule(projects, { keys: [firstKey], startsIn: { from: "2000-01-01" }, finishesIn: { to: "2099-12-31" } });
  assert.equal(byKey.ok, true);
  if (!byKey.ok) return;
  for (const field of ["keys", "startsIn", "finishesIn"]) coveredSchedule.add(field);
  assert.equal(byKey.total, 1);
  assert.equal(byKey.plannedFinish, byFinish.rows[0]!.plannedFinish);

  const limitedSchedule = querySchedule(projects, { limit: 1 });
  assert.equal(limitedSchedule.ok, true);
  if (!limitedSchedule.ok) return;
  coveredSchedule.add("limit");
  assert.equal(limitedSchedule.rows.length, 1);
  assert.equal(limitedSchedule.total, schedule.total);
  assert.equal(limitedSchedule.rows.length + limitedSchedule.leftOut, limitedSchedule.total);
  assert.equal(limitedSchedule.start, schedule.start);
  assert.equal(limitedSchedule.finish, schedule.finish);

  for (const groupBy of ["", ...SCHEDULE_GROUPINGS]) {
    const grouped = querySchedule(projects, { groupBy: groupBy as "trade" });
    assert.equal(grouped.ok, true);
    if (!grouped.ok) return;
    coveredSchedule.add("groupBy");
    if (!groupBy) continue;
    assert.equal(grouped.groups.reduce((sum, row) => sum + row.count, 0) + grouped.ungrouped + grouped.rowsInGroupsLeftOut, grouped.total);
    assert.equal(grouped.start, schedule.start);
    assert.equal(grouped.finish, schedule.finish);
    const limitedGroups = querySchedule(projects, { groupBy: groupBy as "trade", limit: 1 });
    assert.equal(limitedGroups.ok, true);
    if (!limitedGroups.ok) return;
    assert.equal(limitedGroups.groups.length, Math.min(1, grouped.groups.length));
    assert.equal(
      limitedGroups.groups.reduce((sum, row) => sum + row.count, 0) + limitedGroups.ungrouped + limitedGroups.rowsInGroupsLeftOut,
      limitedGroups.total,
    );
    assert.equal(limitedGroups.start, schedule.start);
    assert.equal(limitedGroups.finish, schedule.finish);
    for (const field of SCHEDULE_QUERY_FIELDS) {
      if (field === "groupBy") continue;
      const crossed = querySchedule(projects, {
        groupBy: groupBy as "trade",
        ...(field === "trades" ? { trades: [names.scheduleTrade] } : {}),
        ...(field === "places" ? { places: [names.otherPlace] } : {}),
        ...(field === "projects" ? { projects: [names.project] } : {}),
        ...(field === "status" ? { status: "open" as const } : {}),
        ...(field === "critical" ? { critical: true } : {}),
        ...(field === "atRisk" ? { atRisk: true } : {}),
        ...(field === "sort" ? { sort: "name" as const } : {}),
        ...(field === "limit" ? { limit: 1 } : {}),
      });
      if (!crossed.ok) {
        assert.equal(["unknown-name", "unsupported-filter", "missing-source"].includes(crossed.code), true);
        continue;
      }
      assert.equal(
        crossed.groups.reduce((sum, row) => sum + row.count, 0) + crossed.ungrouped + crossed.rowsInGroupsLeftOut,
        crossed.total,
      );
      if (field === "limit") assert.equal(crossed.groups.length <= 1, true);
    }
  }

  for (const field of RECORD_QUERY_FIELDS) assert.equal(coveredRecords.has(field), true, field);
  if (progress.ok || queryProgress(projects).ok === false) {
    for (const field of PROGRESS_QUERY_FIELDS) {
      if (!progress.ok && queryProgress(projects, {}).ok === false) continue;
      assert.equal(coveredProgress.has(field), true, field);
    }
  }
  for (const field of SCHEDULE_QUERY_FIELDS) assert.equal(coveredSchedule.has(field), true, field);
  for (const field of KEY_QUERY_FIELDS) assert.equal(coveredKeys.has(field), true, field);
}

async function buildSecondProject(): Promise<Project> {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Ridge Clinic",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error("create");
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Wing C", rank: "Hall", parentId: "" })).ok, true);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Wing D", rank: "Hall", parentId: "" })).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "Plumbing")).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "HVAC")).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "companies", "North Co")).ok, true);

  const punch = draft("procore-punch", "Clinic punch", ["#", "Title", "Status", "Location", "Trade", "Assignee Company", "Due Date", "Date Created"], [
    ["1", "Valve", "Work Required", "Wing C", "Plumbing", "North Co", "12/01/2026", "11/01/2026"],
    ["2", "Sink", "Closed", "Wing D", "HVAC", "North Co", "12/20/2026", "11/02/2026"],
    ["3", "Tile", "Initiated", "Wing D", "", "North Co", "12/20/2026", "12/01/2026"],
    ["4", "Paint", "Work Required", "Wing C", "HVAC", "North Co", "11/01/2026", "10/01/2026"],
  ], "2026-12-15");
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, punch)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);

  const rfi = draft("procore-rfi", "Clinic RFIs", ["Number", "Subject", "Status", "Due Date"], [
    ["10", "Header", "Open", "12/10/2026"],
    ["11", "Pad", "Closed", "12/20/2026"],
  ], "2026-12-15");
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, rfi)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);

  const progress = draft("doxel-progress", "Clinic progress", [
    "report_date", "trade", "progress_category_name", "floor_name", "zone_name",
    "quantity_installed", "quantity_total", "unit", "percent_complete", "planned_percent_complete", "ahead_behind_days",
  ], [
    ["15 Dec 2026", "Overall", "All", "All", "All", "70", "100", "demo units", "0.7", "1", "-8"],
    ["15 Dec 2026", "Plumbing", "All", "All", "All", "40", "100", "demo units", "0.4", "1", "-20"],
    ["15 Dec 2026", "HVAC", "All", "All", "All", "90", "100", "demo units", "0.9", "1", "2"],
    ["15 Dec 2026", "Plumbing", "Pipe", "All", "All", "40", "100", "LF", "0.4", "1", "-20"],
    ["15 Dec 2026", "Plumbing", "Pipe", "Wing C", "All", "20", "50", "LF", "0.4", "1", "-20"],
    ["15 Dec 2026", "Plumbing", "Pipe", "Wing D", "All", "20", "50", "LF", "0.4", "1", "-18"],
    ["15 Dec 2026", "Overall", "All", "Wing C", "All", "30", "50", "demo units", "0.6", "1", "-9"],
    ["15 Dec 2026", "Overall", "All", "Wing D", "All", "40", "50", "demo units", "0.8", "1", "-4"],
    ["15 Dec 2026", "HVAC", "Duct", "All", "All", "90", "100", "LF", "0.9", "1", "2"],
  ], "2026-12-15");
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, progress)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);

  const { readTable } = await import("../lib/sheet");
  const table = readTable("schedule.xer", readFileSync(path.join(process.cwd(), "tests/fixtures/schedule.xer")), "mdy");
  assert.equal("code" in table, false);
  if ("code" in table) throw new Error(table.code);
  const schedule: ImportDraft = {
    datasetName: "Clinic schedule",
    preset: "p6-schedule",
    fileName: "schedule.xer",
    sheetName: table.sheetName,
    exportDate: table.exportDate || "2026-12-06",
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
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, schedule)).ok, true);
  assert.equal((await store.saveValues("production", ada, created.id, { places: [], statuses: [], trades: [], companies: [] })).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);

  const project = await store.projectFor("production", created.id, ada);
  assert.ok(project);
  return project!;
}
