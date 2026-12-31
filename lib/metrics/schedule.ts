import { onCriticalPath } from "../import";
import type { Dataset, ImportRecord, ImportVersion, Project } from "../types";
import {
  acceptedSources,
  currentVersion,
  emptyFilters,
  error,
  folded,
  levelLabels,
  nameAllowed,
  placeFilterMatch,
  placeLabelMap,
  placeNames,
  projectNames,
  resolveNames,
  tradeNames,
} from "./names";
import { applyGroupLimit, applyLimit } from "./limit";
import { absentNames, alikeIn, extras, missingValues, rankingOf } from "./coverage";
import type { ActivityRow, FinishGroup, MetricError, MetricResult, NameFilter, ScheduleQuery, ScheduleResult } from "./types";
import {
  PLACE_LEVELS,
  SCHEDULE_GROUPINGS,
  SCHEDULE_QUERY_FIELDS,
  SCHEDULE_SORTS,
  checkBoolean,
  checkChoice,
  checkKeys,
  checkLimit,
  checkNameFilter,
  checkRange,
  checkStatus,
  inRange,
  unknownFields,
} from "./validate";

type ScheduleFile = { project: Project; dataset: Dataset; version: ImportVersion };

export function querySchedule(projects: Project[], query: ScheduleQuery = {}): MetricResult<ScheduleResult> {
  const extra = unknownFields(query, SCHEDULE_QUERY_FIELDS);
  if (extra) return extra;

  const schedules = currentSchedules(projects);
  if (schedules.length === 0) {
    return error("missing-source", "sources", "p6-schedule", acceptedSources(projects).map((item) => item.preset));
  }

  const trades = named(checkNameFilter(query.trades, "trades"), tradeNames(projects), "trades");
  if ("ok" in trades) return trades;
  const places = named(checkNameFilter(query.places, "places"), placeNames(projects), "places");
  if ("ok" in places) return places;
  const namedProjects = named(checkNameFilter(query.projects, "projects"), projectNames(projects), "projects");
  if ("ok" in namedProjects) return namedProjects;
  const status = checkStatus(query.status);
  if ("ok" in status) return status;
  const resolvedStatus = resolveNames(status, ["open", "closed", "draft", "unknown"], "status");
  if ("ok" in resolvedStatus) return resolvedStatus;

  const critical = checkBoolean(query.critical, "critical");
  if (critical && typeof critical === "object") return critical;
  const atRisk = checkBoolean(query.atRisk, "atRisk");
  if (atRisk && typeof atRisk === "object") return atRisk;
  const groupBy = checkChoice(query.groupBy, "groupBy", SCHEDULE_GROUPINGS);
  if (typeof groupBy !== "string") return groupBy;
  const sort = checkChoice(query.sort, "sort", SCHEDULE_SORTS);
  if (typeof sort !== "string") return sort;
  const limit = checkLimit(query.limit);
  if (limit && typeof limit === "object") return limit;

  const startsIn = checkRange(query.startsIn, "startsIn");
  if (startsIn && "ok" in startsIn) return startsIn;
  const finishesIn = checkRange(query.finishesIn, "finishesIn");
  if (finishesIn && "ok" in finishesIn) return finishesIn;
  const keys = query.keys === undefined || query.keys === null ? null : checkKeys(query.keys);
  if (keys && !Array.isArray(keys)) return keys;
  const wanted = keys ? new Set(keys.map((key) => folded(key))) : null;

  const filters = emptyFilters();
  if (keys) filters.keys = keys;
  if (startsIn || finishesIn) filters.ranges = { ...(startsIn ? { startsIn } : {}), ...(finishesIn ? { finishesIn } : {}) };
  filters.sources = ["p6-schedule"];
  filters.trades = trades;
  filters.places = places;
  filters.projects = namedProjects;
  filters.status = resolvedStatus;
  filters.critical = critical ?? null;
  filters.atRisk = atRisk ?? null;
  filters.groupBy = groupBy;
  filters.sort = sort;
  filters.limit = limit ?? null;

  const selected = schedules.filter((item) => nameAllowed(item.project.name, namedProjects));
  if (selected.length === 0) {
    return error("missing-source", "sources", "p6-schedule", acceptedSources(projects).map((item) => item.preset));
  }
  if (selected.some((item) => item.version.needsScheduleReimport)) {
    return error("needs-reimport", "sources", "p6-schedule", ["Import the schedule again"]);
  }
  const dataDate = scheduleDate(selected[0]!.version);
  const all = selected.flatMap((item) => activityRows(item, scheduleDate(item.version)));
  if (keys) {
    const present = new Set(all.map((row) => folded(row.key)));
    const absent = keys.find((key) => !present.has(folded(key)));
    if (absent) return error("unknown-name", "keys", absent, []);
  }
  const passes = (row: ActivityRow, skip = "") => {
    if (wanted && !wanted.has(folded(row.key))) return false;
    if (!inRange(row.start, startsIn) || !inRange(row.finish, finishesIn)) return false;
    if (skip !== "trade" && !nameAllowed(row.trade, trades)) return false;
    if (skip !== "place" && !placeFilterMatch(projects, row, places)) return false;
    if (resolvedStatus.include?.length && !resolvedStatus.include.includes(row.meaning)) return false;
    if (resolvedStatus.exclude?.includes(row.meaning)) return false;
    if (critical === true && !row.critical) return false;
    if (critical === false && row.critical) return false;
    if (atRisk === true && !row.atRisk) return false;
    if (atRisk === false && row.atRisk) return false;
    return true;
  };
  const rows = all.filter((row) => passes(row));
  const gaps = missingValues(all, [
    { field: "trade", filter: trades, blank: (row) => !row.trade },
    { field: "place", filter: places, blank: (row) => !row.place },
  ], passes);
  const order = sort || (groupBy ? "finish" : "");
  const measure = (item: { start: string; finish: string; count?: number }) => (order === "count" ? item.count : order === "start" ? item.start : item.finish);

  const sorted = sortActivities(rows, sort);
  const grouped = groupBy ? finishGroups(sorted, labeler(projects, groupBy), sort) : { groups: [] as FinishGroup[], ungrouped: 0 };
  const span = activitySpan(sorted, sorted.length > 0 ? projectFinish(selected) : "");
  const baselineChecked = sorted.some((row) => row.baselineFinish);
  const limitedRows = applyLimit(sorted, limit ?? null);
  const limitedGroups = groupBy
    ? applyGroupLimit(grouped.groups, limit ?? null, (row) => row.count)
    : { shown: grouped.groups, groupsLeftOut: 0, rowsLeftOut: 0 };

  return {
    ok: true,
    rows: limitedRows.shown,
    groups: limitedGroups.shown,
    start: span.start,
    finish: span.finish,
    ...otherDates(sorted),
    total: sorted.length,
    keys: sorted.map((row) => row.key),
    sources: acceptedSources(projects).filter((item) => item.preset === "p6-schedule" && nameAllowed(item.projectName, namedProjects)),
    asOf: dataDate,
    dataDate,
    sourceDates: Object.fromEntries(selected.map((item) => [item.dataset.id, scheduleDate(item.version)])),
    filters,
    ungrouped: grouped.ungrouped,
    leftOut: groupBy ? 0 : limitedRows.leftOut,
    groupsLeftOut: limitedGroups.groupsLeftOut,
    rowsInGroupsLeftOut: limitedGroups.rowsLeftOut,
    baselineChecked,
    baselineNote: baselineChecked ? "" : "The baseline part couldn't be checked.",
    ...extras({
      missingValues: gaps,
      absentNames: absentNames("trades", trades, all.map((row) => row.trade)),
      ranking: !order || order === "name" ? undefined
        : groupBy ? rankingOf(order, grouped.groups, (g) => g.label, measure)
        : order === "count" ? undefined : rankingOf(order, sorted, (row) => row.key, measure),
      alikeNames: alikeIn(projects, all, ["trade"]),
    }),
  };
}

export function activitySpan(rows: { start?: string; finish?: string }[], projectFinish = "") {
  const starts = rows.map((row) => row.start || "").filter(Boolean).sort();
  const finishes = rows.map((row) => row.finish || "").filter(Boolean).sort();
  return {
    start: starts[0] ?? "",
    finish: finishes.at(-1) || (finishes.length === 0 ? projectFinish : ""),
  };
}

export function activityAtRisk(record: ImportRecord, dataDate: string) {
  const finish = record.finish || "";
  const baseline = record.baselineFinish || "";
  if (finish && baseline && finish > baseline) return true;
  const open = record.meaning !== "closed" && record.statusRaw.trim().toLowerCase() !== "complete";
  return Boolean(open && finish && dataDate && finish < dataDate);
}

function named(filter: MetricError | NameFilter, choices: string[], field: string) {
  if ("ok" in filter) return filter;
  return resolveNames(filter, choices, field);
}

function currentSchedules(projects: Project[]): ScheduleFile[] {
  const found: ScheduleFile[] = [];
  for (const project of projects) {
    for (const dataset of project.datasets) {
      if (dataset.preset !== "p6-schedule") continue;
      const version = currentVersion(dataset);
      if (version) found.push({ project, dataset, version });
    }
  }
  return found;
}

function activityRows(item: ScheduleFile, dataDate: string): ActivityRow[] {
  const places = placeLabelMap(item.project);
  const asOf = scheduleDate(item.version);
  return item.version.records.filter((record) => record.key).map((record) => ({
    projectId: item.project.id,
    projectName: item.project.name,
    datasetId: item.dataset.id,
    key: record.key,
    title: record.title,
    trade: (record.trade || record.tradeRaw || "").trim(),
    place: record.placeId ? places.get(record.placeId) ?? "" : "",
    placeId: record.placeId ?? "",
    locationRaw: record.locationRaw,
    statusRaw: record.statusRaw,
    meaning: record.meaning,
    start: record.start ?? "",
    finish: record.finish || "",
    plannedStart: record.plannedStart || "",
    plannedFinish: record.plannedFinish || "",
    baselineFinish: record.baselineFinish || "",
    totalFloat: record.totalFloat ?? null,
    critical: onCriticalPath(record),
    atRisk: activityAtRisk(record, dataDate),
    companyRaw: record.companyRaw,
    asOf,
    source: item.dataset.name || "Primavera P6",
  }));
}

function otherDates(rows: ActivityRow[]) {
  const planned = activitySpan(rows.map((row) => ({ start: row.plannedStart, finish: row.plannedFinish })));
  const baseline = activitySpan(rows.map((row) => ({ finish: row.baselineFinish })));
  return { plannedStart: planned.start, plannedFinish: planned.finish, baselineFinish: baseline.finish };
}

function labeler(projects: Project[], groupBy: string): (row: ActivityRow) => string {
  if ((PLACE_LEVELS as readonly string[]).includes(groupBy)) return levelLabels(projects, groupBy);
  if (groupBy === "project") return (row) => row.projectName;
  if (groupBy === "trade") return (row) => row.trade;
  return (row) => row.place;
}

function finishGroups(rows: ActivityRow[], labelOf: (row: ActivityRow) => string, sort: string): { groups: FinishGroup[]; ungrouped: number } {
  const grouped = new Map<string, ActivityRow[]>();
  let ungrouped = 0;
  for (const row of rows) {
    const label = labelOf(row);
    if (!label || folded(label) === "overall") {
      ungrouped += 1;
      continue;
    }
    const list = grouped.get(label) ?? [];
    list.push(row);
    grouped.set(label, list);
  }
  const groups = [...grouped.entries()]
    .map(([label, items]) => {
      const span = activitySpan(items);
      return { label, start: span.start, finish: span.finish, ...otherDates(items), count: items.length };
    })
    .sort((a, b) => {
      if (sort === "name") return a.label.localeCompare(b.label);
      if (sort === "count") return b.count - a.count || a.label.localeCompare(b.label);
      if (sort === "finishSoonest") return (a.finish || "9999").localeCompare(b.finish || "9999") || a.label.localeCompare(b.label);
      if (sort === "start") return (a.start || "9999").localeCompare(b.start || "9999") || a.label.localeCompare(b.label);
      return b.finish.localeCompare(a.finish) || a.label.localeCompare(b.label);
    });
  return { groups, ungrouped };
}

function projectFinish(schedules: ScheduleFile[]) {
  const dates = [...new Set(schedules.map((item) => scheduleFinish(item.version)).filter(Boolean))];
  return dates.length === 1 ? dates[0] ?? "" : "";
}

function scheduleFinish(version: ImportVersion) {
  return version.records.map((record) => record.scheduledFinish || "").find(Boolean) ?? "";
}

function scheduleDate(version: ImportVersion) {
  return version.records.map((record) => record.dataDate || "").find(Boolean) || version.exportDate;
}

function sortActivities(rows: ActivityRow[], sort: string) {
  const copy = [...rows];
  if (sort === "name") copy.sort((a, b) => a.title.localeCompare(b.title) || a.key.localeCompare(b.key));
  else if (sort === "finishSoonest") copy.sort((a, b) => (a.finish || "9999").localeCompare(b.finish || "9999") || a.key.localeCompare(b.key));
  else if (sort === "start") copy.sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999") || a.key.localeCompare(b.key));
  else if (sort === "finish") copy.sort((a, b) => (b.finish || "").localeCompare(a.finish || "") || a.key.localeCompare(b.key));
  return copy;
}
