import type { Dataset, ImportRecord, Meaning, Project } from "../types";
import {
  acceptedSources,
  asFilter,
  asOfLine,
  companyNames,
  currentVersion,
  daysBetween,
  emptyFilters,
  error,
  isRecordSource,
  nameAllowed,
  placeFilterMatch,
  placeLabelMap,
  placeNames,
  projectNames,
  recordSourceChoices,
  resolveNames,
  sourceColor,
  sourceName,
  statusFilter,
  tradeNames,
} from "./names";
import type { GroupRow, MetricResult, RecordQuery, RecordResult, RecordRow, RecordSource } from "./types";

export function queryRecords(projects: Project[], query: RecordQuery): MetricResult<RecordResult> {
  const sources = query.sources?.map((item) => item.trim()).filter(Boolean) ?? [];
  if (sources.length === 0) {
    return error("missing-source", "sources", "", recordSourceChoices(projects));
  }
  for (const source of sources) {
    if (!isRecordSource(source)) {
      return error("unsupported-filter", "sources", source, recordSourceChoices(projects));
    }
  }
  const missing = sources.find((source) =>
    !projects.some((project) => project.datasets.some((dataset) => dataset.preset === source && currentVersion(dataset))),
  );
  if (missing) {
    return error("missing-source", "sources", missing, recordSourceChoices(projects));
  }
  const accepted = sources;

  const places = resolveNames(asFilter(query.places), placeNames(projects), "places");
  if ("ok" in places) return places;
  const trades = resolveNames(asFilter(query.trades), tradeNames(projects), "trades");
  if ("ok" in trades) return trades;
  const companies = resolveNames(asFilter(query.companies), companyNames(projects), "companies");
  if ("ok" in companies) return companies;
  const namedProjects = resolveNames(asFilter(query.projects), projectNames(projects), "projects");
  if ("ok" in namedProjects) return namedProjects;
  const status = statusFilter(query.status);
  const statusChoices = ["open", "closed", "draft", "unknown"];
  const resolvedStatus = resolveNames(status, statusChoices, "status");
  if ("ok" in resolvedStatus) return resolvedStatus;

  if (query.groupBy && !["place", "trade", "company", "project", "source"].includes(query.groupBy)) {
    return error("unsupported-filter", "groupBy", query.groupBy, ["place", "trade", "company", "project", "source"]);
  }

  const filters = emptyFilters();
  filters.sources = sources;
  filters.status = resolvedStatus.include ?? [];
  filters.places = places;
  filters.trades = trades;
  filters.companies = companies;
  filters.projects = namedProjects;
  filters.overdue = query.overdue === true ? true : query.overdue === false ? false : null;
  filters.daysOpenGreaterThan = query.daysOpenGreaterThan ?? null;
  filters.groupBy = query.groupBy ?? "";
  filters.sort = query.sort ?? "";
  filters.limit = query.limit ?? null;

  const current = currentRecordRows(projects, accepted as RecordSource[]);
  const matched = sortRows(filterRows(current, projects, {
    status: resolvedStatus,
    places,
    trades,
    companies,
    projects: namedProjects,
    overdue: query.overdue === true,
    daysOpenGreaterThan: query.daysOpenGreaterThan ?? null,
  }), query.sort);
  const limited = query.limit ? matched.slice(0, query.limit) : matched;
  const groups = query.groupBy
    ? groupRows(matched, current.filter((row) => projectAllowed(row, namedProjects) && sourceAllowed(row, sources)), query.groupBy)
    : [];
  const trend = query.trend ? trendPoints(projects, accepted as RecordSource[], {
    status: resolvedStatus,
    places,
    trades,
    companies,
    projects: namedProjects,
    overdue: query.overdue === true,
    daysOpenGreaterThan: query.daysOpenGreaterThan ?? null,
  }) : [];

  const pool = filterRows(current, projects, {
    status: resolvedStatus,
    places,
    trades,
    companies,
    projects: namedProjects,
    overdue: false,
    daysOpenGreaterThan: null,
  });
  const missingDue = query.overdue ? pool.filter((row) => row.meaning === "open" && !row.due).length : 0;
  const missingCreated = query.daysOpenGreaterThan != null ? pool.filter((row) => !row.created).length : 0;
  const used = acceptedSources(projects).filter((item) => accepted.includes(item.preset) && projects.some((project) => project.id === item.projectId));

  return {
    ok: true,
    rows: limited,
    groups: query.limit && query.groupBy ? groups.slice(0, query.limit) : groups,
    trend,
    total: matched.length,
    keys: matched.map((row) => row.key),
    sources: used,
    asOf: asOfLine(matched.map((row) => row.asOf).concat(used.map((item) => item.asOf))),
    filters,
    missingDue,
    missingCreated,
  };
}

export function recordsByKeys(projects: Project[], keys: string[], sources?: string[]): MetricResult<RecordResult> {
  if (!keys.length) {
    return error("missing-filter", "keys", "", []);
  }
  const wanted = new Set(keys);
  const sourceList = sources?.length ? sources : recordSourceChoices(projects);
  if (sourceList.length === 0) return error("missing-source", "sources", "", []);
  for (const source of sourceList) {
    if (!isRecordSource(source) && source !== "p6-schedule" && source !== "doxel-progress") {
      return error("unknown-name", "sources", source, [...recordSourceChoices(projects), "p6-schedule", "doxel-progress"]);
    }
    const present = projects.some((project) => project.datasets.some((dataset) => dataset.preset === source && currentVersion(dataset)));
    if (!present) return error("missing-source", "sources", source, recordSourceChoices(projects));
  }
  const rows = allCurrentRows(projects).filter((row) => wanted.has(row.key) && (!sources?.length || sources.includes(row.preset)));
  const filters = emptyFilters();
  filters.sources = sourceList;
  return {
    ok: true,
    rows,
    groups: [],
    trend: [],
    total: rows.length,
    keys: rows.map((row) => row.key),
    sources: acceptedSources(projects).filter((item) => sourceList.includes(item.preset)),
    asOf: asOfLine(rows.map((row) => row.asOf)),
    filters,
    missingDue: 0,
    missingCreated: 0,
  };
}

type RowFilter = {
  status: { include?: string[]; exclude?: string[] };
  places: { include?: string[]; exclude?: string[] };
  trades: { include?: string[]; exclude?: string[] };
  companies: { include?: string[]; exclude?: string[] };
  projects: { include?: string[]; exclude?: string[] };
  overdue: boolean;
  daysOpenGreaterThan: number | null;
};

function currentRecordRows(projects: Project[], sources: RecordSource[]) {
  const rows: RecordRow[] = [];
  for (const project of projects) {
    for (const dataset of project.datasets) {
      if (!isRecordSource(dataset.preset) || !sources.includes(dataset.preset)) continue;
      const version = currentVersion(dataset);
      if (!version) continue;
      rows.push(...versionRows(project, dataset, version.exportDate, version.records));
    }
  }
  return rows;
}

function allCurrentRows(projects: Project[]) {
  const rows: RecordRow[] = [];
  for (const project of projects) {
    for (const dataset of project.datasets) {
      const version = currentVersion(dataset);
      if (!version) continue;
      rows.push(...versionRows(project, dataset, version.exportDate, version.records));
    }
  }
  return rows;
}

function versionRows(project: Project, dataset: Dataset, asOf: string, records: ImportRecord[]) {
  const places = placeLabelMap(project);
  return records.filter((record) => record.key).map((record) => toRow(project, dataset, asOf, record, places));
}

function toRow(project: Project, dataset: Dataset, asOf: string, record: ImportRecord, places: Map<string, string>): RecordRow {
  const due = record.due ?? "";
  const created = record.created ?? "";
  const overdueDays = record.meaning === "open" && due && due < asOf ? daysBetween(due, asOf) : null;
  const daysOpen = record.meaning === "open" && created && created <= asOf ? daysBetween(created, asOf) : null;
  return {
    projectId: project.id,
    projectName: project.name,
    datasetId: dataset.id,
    preset: isRecordSource(dataset.preset) ? dataset.preset : "",
    source: sourceName(dataset.preset || "", dataset.name),
    color: sourceColor(dataset.preset || ""),
    asOf,
    key: record.key,
    title: record.title,
    meaning: record.meaning,
    place: record.placeId ? places.get(record.placeId) ?? "" : "",
    placeId: record.placeId ?? "",
    locationRaw: record.locationRaw,
    trade: record.trade ?? "",
    company: record.company ?? "",
    ball: record.ball,
    due,
    created,
    statusRaw: record.statusRaw,
    overdueDays,
    daysOpen,
  };
}

function filterRows(rows: RecordRow[], projects: Project[], filter: RowFilter) {
  return rows.filter((row) => {
    if (!projectAllowed(row, filter.projects)) return false;
    if (filter.status.include?.length && !filter.status.include.includes(row.meaning)) return false;
    if (filter.status.exclude?.includes(row.meaning)) return false;
    if (!placeFilterMatch(projects, row, filter.places)) return false;
    if (!nameAllowed(row.trade, filter.trades)) return false;
    if (!nameAllowed(row.company, filter.companies)) return false;
    if (filter.overdue && row.overdueDays === null) return false;
    if (filter.daysOpenGreaterThan !== null && (row.daysOpen === null || row.daysOpen <= filter.daysOpenGreaterThan)) return false;
    return true;
  });
}

function projectAllowed(row: RecordRow, filter: { include?: string[]; exclude?: string[] }) {
  return nameAllowed(row.projectName, filter);
}

function sourceAllowed(row: RecordRow, sources: string[]) {
  return sources.includes(row.preset);
}

function sortRows(rows: RecordRow[], sort: RecordQuery["sort"]) {
  const copy = [...rows];
  if (sort === "oldest") copy.sort((a, b) => (a.created || "9999").localeCompare(b.created || "9999") || a.key.localeCompare(b.key));
  else if (sort === "daysOpen") copy.sort((a, b) => (b.daysOpen ?? -1) - (a.daysOpen ?? -1) || a.key.localeCompare(b.key));
  else copy.sort((a, b) => (b.overdueDays ?? -1) - (a.overdueDays ?? -1) || a.key.localeCompare(b.key));
  return copy;
}

function groupLabel(row: RecordRow, groupBy: NonNullable<RecordQuery["groupBy"]>) {
  if (groupBy === "trade") return row.trade;
  if (groupBy === "company") return row.company;
  if (groupBy === "project") return row.projectName;
  if (groupBy === "source") return row.source;
  return row.place;
}

function groupRows(matched: RecordRow[], wider: RecordRow[], groupBy: NonNullable<RecordQuery["groupBy"]>): GroupRow[] {
  const groups = new Map<string, RecordRow[]>();
  for (const row of matched) {
    const label = groupLabel(row, groupBy);
    if (!label) continue;
    const list = groups.get(label) ?? [];
    list.push(row);
    groups.set(label, list);
  }
  return [...groups.entries()]
    .map(([label, rows]) => ({
      label,
      count: rows.length,
      total: wider.filter((row) => groupLabel(row, groupBy) === label).length,
      overdue: rows.filter((row) => row.overdueDays !== null).length,
      asOf: [...new Set(rows.map((row) => row.asOf))].sort().at(-1) ?? "",
      source: rows[0]?.source ?? "",
      color: rows[0]?.color ?? "#9A9A96",
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function trendPoints(projects: Project[], sources: RecordSource[], filter: RowFilter) {
  const dates = new Map<string, number>();
  for (const project of projects) {
    for (const dataset of project.datasets) {
      if (!isRecordSource(dataset.preset) || !sources.includes(dataset.preset)) continue;
      for (const version of dataset.versions) {
        const rows = filterRows(versionRows(project, dataset, version.exportDate, version.records), projects, filter);
        dates.set(version.exportDate, (dates.get(version.exportDate) ?? 0) + rows.length);
      }
    }
  }
  return [...dates.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, count]) => ({ date, count }));
}
