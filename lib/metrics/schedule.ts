import { onCriticalPath } from "../import";
import type { Dataset, ImportRecord, ImportVersion, Project } from "../types";
import {
  acceptedSources,
  asFilter,
  currentVersion,
  emptyFilters,
  error,
  folded,
  nameAllowed,
  placeFilterMatch,
  placeLabelMap,
  placeNames,
  projectNames,
  resolveNames,
  statusFilter,
  tradeNames,
} from "./names";
import type { ActivityRow, FinishGroup, MetricResult, ScheduleQuery, ScheduleResult } from "./types";

type ScheduleFile = { project: Project; dataset: Dataset; version: ImportVersion };

export function querySchedule(projects: Project[], query: ScheduleQuery = {}): MetricResult<ScheduleResult> {
  const schedules = currentSchedules(projects);
  if (schedules.length === 0) {
    return error("missing-source", "sources", "p6-schedule", acceptedSources(projects).map((item) => item.preset));
  }

  const trades = resolveNames(asFilter(query.trades), tradeNames(projects), "trades");
  if ("ok" in trades) return trades;
  const places = resolveNames(asFilter(query.places), placeNames(projects), "places");
  if ("ok" in places) return places;
  const namedProjects = resolveNames(asFilter(query.projects), projectNames(projects), "projects");
  if ("ok" in namedProjects) return namedProjects;
  const status = statusFilter(query.status);
  const resolvedStatus = resolveNames(status, ["open", "closed", "draft", "unknown"], "status");
  if ("ok" in resolvedStatus) return resolvedStatus;

  if (query.groupBy && query.groupBy !== "trade" && query.groupBy !== "place") {
    return error("unsupported-filter", "groupBy", query.groupBy, ["trade", "place"]);
  }

  const filters = emptyFilters();
  filters.sources = ["p6-schedule"];
  filters.trades = trades;
  filters.places = places;
  filters.projects = namedProjects;
  filters.status = resolvedStatus;
  filters.critical = query.critical === true ? true : query.critical === false ? false : null;
  filters.atRisk = query.atRisk === true ? true : query.atRisk === false ? false : null;
  filters.groupBy = query.groupBy ?? "";
  filters.sort = query.sort ?? "";
  filters.limit = query.limit ?? null;

  const dataDate = scheduleDate(schedules[0]!.version);
  const rows = schedules.flatMap((item) => activityRows(item, dataDate)).filter((row) => {
    if (!nameAllowed(row.projectName, namedProjects)) return false;
    if (!nameAllowed(row.trade, trades)) return false;
    if (!placeFilterMatch(projects, row, places)) return false;
    if (resolvedStatus.include?.length && !resolvedStatus.include.includes(row.meaning)) return false;
    if (resolvedStatus.exclude?.includes(row.meaning)) return false;
    if (query.critical === true && !row.critical) return false;
    if (query.critical === false && row.critical) return false;
    if (query.atRisk === true && !row.atRisk) return false;
    if (query.atRisk === false && row.atRisk) return false;
    return true;
  });

  const sorted = sortActivities(rows, query.sort);
  const limited = query.limit ? sorted.slice(0, query.limit) : sorted;
  const groups = query.groupBy ? finishGroups(sorted, query.groupBy) : [];
  const filtered = Boolean(
    trades.include?.length || trades.exclude?.length
    || places.include?.length || places.exclude?.length
    || namedProjects.include?.length || namedProjects.exclude?.length
    || resolvedStatus.include?.length || resolvedStatus.exclude?.length
    || query.critical === true || query.critical === false
    || query.atRisk === true || query.atRisk === false,
  );
  const finish = query.groupBy
    ? ""
    : filtered
      ? latestFinish(sorted)
      : projectFinish(schedules);

  return {
    ok: true,
    rows: limited,
    groups: query.limit && query.groupBy ? groups.slice(0, query.limit) : groups,
    finish,
    total: sorted.length,
    keys: sorted.map((row) => row.key),
    sources: acceptedSources(projects).filter((item) => item.preset === "p6-schedule"),
    asOf: dataDate,
    dataDate,
    filters,
  };
}

export function activityAtRisk(record: ImportRecord, dataDate: string) {
  const finish = record.finish || "";
  const baseline = record.baselineFinish || "";
  if (finish && baseline && finish > baseline) return true;
  const open = record.meaning !== "closed" && record.statusRaw.trim().toLowerCase() !== "complete";
  return Boolean(open && finish && dataDate && finish < dataDate);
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
    baselineFinish: record.baselineFinish || "",
    totalFloat: record.totalFloat ?? null,
    critical: onCriticalPath(record),
    atRisk: activityAtRisk(record, dataDate),
    companyRaw: record.companyRaw,
    asOf,
    source: item.dataset.name || "Primavera P6",
  }));
}

function finishGroups(rows: ActivityRow[], groupBy: "trade" | "place"): FinishGroup[] {
  const latest = new Map<string, { finish: string; count: number }>();
  for (const row of rows) {
    const label = groupBy === "trade" ? row.trade : row.place;
    if (!label || folded(label) === "overall") continue;
    const prior = latest.get(label) ?? { finish: "", count: 0 };
    prior.count += 1;
    if (row.finish && (!prior.finish || row.finish > prior.finish)) prior.finish = row.finish;
    latest.set(label, prior);
  }
  return [...latest.entries()]
    .map(([label, value]) => ({ label, finish: value.finish, count: value.count }))
    .sort((a, b) => b.finish.localeCompare(a.finish) || a.label.localeCompare(b.label));
}

function latestFinish(rows: ActivityRow[]) {
  return rows.map((row) => row.finish).filter(Boolean).sort().at(-1) ?? "";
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

function sortActivities(rows: ActivityRow[], sort: ScheduleQuery["sort"]) {
  const copy = [...rows];
  if (sort === "name") copy.sort((a, b) => a.title.localeCompare(b.title) || a.key.localeCompare(b.key));
  else if (sort === "finish") copy.sort((a, b) => (b.finish || "").localeCompare(a.finish || "") || a.key.localeCompare(b.key));
  return copy;
}
