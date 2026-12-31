import { meaningLabel } from "../import";
import type { Dataset, ImportRecord, Meaning, Project } from "../types";
import {
  acceptedSources,
  asOfLine,
  ballNames,
  companyNames,
  currentVersion,
  daysBetween,
  emptyFilters,
  error,
  isRecordSource,
  levelLabels,
  nameAllowed,
  placeFilterMatch,
  placeLabelMap,
  placeNames,
  projectNames,
  recordSourceChoices,
  resolveNames,
  sourceColor,
  sourceName,
  tradeNames,
} from "./names";
import type { DateRange, GroupRow, KeyQuery, MetricError, MetricResult, NameFilter, RecordQuery, RecordResult, RecordRow, RecordSource } from "./types";
import {
  PLACE_LEVELS,
  RECORD_GROUPINGS,
  RECORD_QUERY_FIELDS,
  RECORD_SORTS,
  checkBoolean,
  checkChoice,
  checkDaysOpen,
  checkKeys,
  checkLimit,
  checkNameFilter,
  checkRange,
  checkSources,
  checkStatus,
  inRange,
  unknownFields,
} from "./validate";
import { applyGroupLimit, applyLimit } from "./limit";
import { absentNames, alikeIn, extras, missingValues, rankingOf } from "./coverage";

export function queryRecords(projects: Project[], query: RecordQuery): MetricResult<RecordResult> {
  const extra = unknownFields(query, RECORD_QUERY_FIELDS);
  if (extra) return extra;

  const sources = checkSources(query.sources, recordSourceChoices(projects), true);
  if (!Array.isArray(sources)) return sources;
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

  const places = named(checkNameFilter(query.places, "places"), placeNames(projects), "places");
  if ("ok" in places) return places;
  const trades = named(checkNameFilter(query.trades, "trades"), tradeNames(projects), "trades");
  if ("ok" in trades) return trades;
  const useHolder = checkBoolean(query.holderForCompany, "holderForCompany");
  if (useHolder && typeof useHolder === "object") return useHolder;
  const companies = named(checkNameFilter(query.companies, "companies"), useHolder ? [...new Set([...companyNames(projects), ...ballNames(projects)])] : companyNames(projects), "companies");
  if ("ok" in companies) return companies;
  const ball = named(checkNameFilter(query.ball, "ball"), ballNames(projects), "ball");
  if ("ok" in ball) return ball;
  const namedProjects = named(checkNameFilter(query.projects, "projects"), projectNames(projects), "projects");
  if ("ok" in namedProjects) return namedProjects;
  const status = checkStatus(query.status);
  if ("ok" in status) return status;
  const resolvedStatus = resolveNames(status, ["open", "closed", "draft", "unknown"], "status");
  if ("ok" in resolvedStatus) return resolvedStatus;

  const overdue = checkBoolean(query.overdue, "overdue");
  if (overdue && typeof overdue === "object") return overdue;
  const daysOpenGreaterThan = checkDaysOpen(query.daysOpenGreaterThan);
  if (daysOpenGreaterThan && typeof daysOpenGreaterThan === "object") return daysOpenGreaterThan;
  const groupBy = checkChoice(query.groupBy, "groupBy", RECORD_GROUPINGS);
  if (typeof groupBy !== "string") return groupBy;
  const sort = checkChoice(query.sort, "sort", RECORD_SORTS);
  if (typeof sort !== "string") return sort;
  const limit = checkLimit(query.limit);
  if (limit && typeof limit === "object") return limit;
  const due = checkRange(query.due, "due");
  if (due && "ok" in due) return due;
  const created = checkRange(query.created, "created");
  if (created && "ok" in created) return created;
  const used = sourcesFor(projects, namedProjects, sources);
  if (used.length === 0) return error("missing-source", "sources", sources.join(", "), recordSourceChoices(projects));
  const trend = checkBoolean(query.trend, "trend");
  if (trend && typeof trend === "object") return trend;

  const filters = emptyFilters();
  filters.sources = sources;
  filters.status = resolvedStatus;
  filters.places = places;
  filters.trades = trades;
  filters.companies = companies;
  if (ball.include || ball.exclude) filters.ball = ball;
  if (useHolder) filters.holderForCompany = true;
  filters.projects = namedProjects;
  filters.overdue = overdue ?? null;
  filters.daysOpenGreaterThan = daysOpenGreaterThan ?? null;
  filters.groupBy = groupBy;
  filters.sort = sort;
  filters.limit = limit ?? null;
  if (due || created) filters.ranges = { ...(due ? { due } : {}), ...(created ? { created } : {}) };

  const rowFilter: RowFilter = {
    status: resolvedStatus,
    places,
    trades,
    companies,
    ball,
    projects: namedProjects,
    overdue: overdue ?? null,
    daysOpenGreaterThan: daysOpenGreaterThan ?? null,
    due,
    created,
  };
  const current = currentRecordRows(projects, sources as RecordSource[], Boolean(useHolder));
  const matched = sortRows(filterRows(current, projects, rowFilter), sort);
  const grouped = groupBy
    ? groupRows(matched, current.filter((row) => projectAllowed(row, namedProjects) && sources.includes(row.preset)), labeler(projects, groupBy), sort)
    : { groups: [] as GroupRow[], values: [] as unknown[], ungrouped: 0 };
  const trendResult = trend === true ? trendPoints(projects, sources as RecordSource[], rowFilter, Boolean(useHolder)) : [];
  if (!Array.isArray(trendResult)) return trendResult;

  const pool = filterRows(current, projects, { ...rowFilter, overdue: null, daysOpenGreaterThan: null });
  const missingDue = due
    ? filterRows(current, projects, { ...rowFilter, due: null }).filter((row) => !row.due).length
    : overdue === true ? pool.filter((row) => row.meaning === "open" && !row.due).length : 0;
  const missingCreated = created
    ? filterRows(current, projects, { ...rowFilter, created: null }).filter((row) => !row.created).length
    : daysOpenGreaterThan != null ? pool.filter((row) => !row.created).length : 0;
  const gaps = missingValues(current, [
    { field: "trade", filter: trades, blank: (row) => !row.trade },
    { field: "company", filter: companies, blank: (row) => !row.company },
    { field: "place", filter: places, blank: (row) => !row.place },
    { field: "holder", filter: ball, blank: (row) => !(row.ball || "").trim() },
  ], (row, skip) => rowPasses(row, projects, rowFilter, skip));
  const inScope = current.filter((row) => projectAllowed(row, namedProjects));
  const absent = [
    ...absentNames("trades", trades, inScope.map((row) => row.trade)),
    ...absentNames("companies", companies, inScope.map((row) => row.company)),
    ...absentNames("ball", ball, inScope.map((row) => row.ball || "")),
  ];
  const byCompany = groupBy === "company" || Boolean(companies.include?.length);
  const substituted = useHolder && byCompany ? matched.filter((row) => fromHolder.has(row)).length : 0;
  // Names are compared over rows that pass every filter except the company or trade, so a split name shows even when one spelling was asked for.
  const alike = alikeIn(projects, current.filter((row) => rowPasses(row, projects, { ...rowFilter, companies: {}, trades: {} })), [
    ...(groupBy === "company" || companies.include?.length || companies.exclude?.length ? ["company" as const] : []),
    ...(groupBy === "trade" || trades.include?.length || trades.exclude?.length ? ["trade" as const] : []),
  ]).filter((pair) => matched.some((row) => pair.names.includes(pair.kind === "company" ? row.company : row.trade)));
  const available = !useHolder && byCompany
    ? current.filter((row) => !row.company && (row.ball || "").trim() && rowPasses(row, projects, rowFilter, "company")).length
    : 0;
  const rankBy = sort === "overdue" ? "overdue" : sort === "" || sort === "count" ? "count" : sort;
  const ranking = groupBy
    ? rankingOf(rankBy, grouped.groups.map((g, i) => ({ label: g.label, value: grouped.values[i] })), (g) => g.label, (g) => g.value)
    : sort && sort !== "count" && !trend
      ? rankingOf(sort, matched, (row) => row.key, (row) => (sort === "oldest" ? row.created : sort === "due" ? row.due : sort === "daysOpen" ? row.daysOpen : row.overdueDays))
      : undefined;
  const limitedRows = applyLimit(matched, limit ?? null);
  const limitedGroups = groupBy
    ? applyGroupLimit(grouped.groups, limit ?? null, (row) => row.count)
    : { shown: grouped.groups, groupsLeftOut: 0, rowsLeftOut: 0 };

  return {
    ok: true,
    rows: limitedRows.shown,
    groups: limitedGroups.shown,
    trend: trendResult,
    total: matched.length,
    overdue: matched.filter((row) => row.overdueDays !== null).length,
    keys: matched.map((row) => row.key),
    sources: used,
    asOf: asOfLine(matched.map((row) => row.asOf).concat(used.map((item) => item.asOf))),
    filters,
    missingDue,
    missingCreated,
    ungrouped: grouped.ungrouped,
    missingKeys: [],
    leftOut: groupBy ? 0 : limitedRows.leftOut,
    groupsLeftOut: limitedGroups.groupsLeftOut,
    rowsInGroupsLeftOut: limitedGroups.rowsLeftOut,
    ...extras({ missingValues: gaps, absentNames: absent, ranking, holderUsed: substituted, holderAvailable: available, alikeNames: alike }),
  };
}

export function recordsByKeys(projects: Project[], query: KeyQuery): MetricResult<RecordResult> {
  const extra = unknownFields(query, ["keys", "sources"]);
  if (extra) return extra;
  const keys = checkKeys(query.keys);
  if (!Array.isArray(keys)) return keys;
  const choices = [...new Set(acceptedSources(projects).map((item) => item.preset).filter(Boolean))];
  const sources = checkSources(query.sources, choices, true);
  if (!Array.isArray(sources)) return sources;
  for (const source of sources) {
    const present = projects.some((project) => project.datasets.some((dataset) => dataset.preset === source && currentVersion(dataset)));
    if (!present) return error("missing-source", "sources", source, choices);
  }

  const wanted = new Set(keys);
  const rows = allCurrentRows(projects).filter((row) => wanted.has(row.key) && sources.includes(row.preset));
  const found = new Set(rows.map((row) => row.key));
  const filters = emptyFilters();
  filters.sources = sources;
  return {
    ok: true,
    rows,
    groups: [],
    trend: [],
    total: rows.length,
    overdue: rows.filter((row) => row.overdueDays !== null).length,
    keys: rows.map((row) => row.key),
    sources: acceptedSources(projects).filter((item) => sources.includes(item.preset)),
    asOf: asOfLine(rows.map((row) => row.asOf)),
    filters,
    missingDue: 0,
    missingCreated: 0,
    ungrouped: 0,
    missingKeys: keys.filter((key) => !found.has(key)),
    leftOut: 0,
    groupsLeftOut: 0,
    rowsInGroupsLeftOut: 0,
  };
}

type RowFilter = {
  status: NameFilter;
  places: NameFilter;
  trades: NameFilter;
  companies: NameFilter;
  ball: NameFilter;
  projects: NameFilter;
  overdue: boolean | null;
  daysOpenGreaterThan: number | null;
  due: DateRange | null;
  created: DateRange | null;
};

function named(filter: MetricError | NameFilter, choices: string[], field: string) {
  if ("ok" in filter) return filter;
  return resolveNames(filter, choices, field);
}

function sourcesFor(projects: Project[], namedProjects: NameFilter, presets: string[]) {
  return acceptedSources(projects).filter((item) => presets.includes(item.preset) && nameAllowed(item.projectName, namedProjects));
}

const fromHolder = new WeakSet<RecordRow>();

function withHolders(rows: RecordRow[], useHolder: boolean) {
  if (!useHolder) return rows;
  for (const row of rows) {
    if (row.company || !(row.ball || "").trim()) continue;
    row.company = row.ball.trim();
    fromHolder.add(row);
  }
  return rows;
}

function currentRecordRows(projects: Project[], sources: RecordSource[], useHolder: boolean) {
  const rows: RecordRow[] = [];
  for (const project of projects) {
    for (const dataset of project.datasets) {
      if (!isRecordSource(dataset.preset) || !sources.includes(dataset.preset)) continue;
      const version = currentVersion(dataset);
      if (!version) continue;
      rows.push(...withHolders(versionRows(project, dataset, version.exportDate, version.records), useHolder));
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
    preset: dataset.preset,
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
  return rows.filter((row) => rowPasses(row, projects, filter));
}

function rowPasses(row: RecordRow, projects: Project[], filter: RowFilter, skip = "") {
  if (!projectAllowed(row, filter.projects)) return false;
  if (filter.status.include?.length && !filter.status.include.includes(row.meaning)) return false;
  if (filter.status.exclude?.includes(row.meaning)) return false;
  if (skip !== "place" && !placeFilterMatch(projects, row, filter.places)) return false;
  if (skip !== "trade" && !nameAllowed(row.trade, filter.trades)) return false;
  if (skip !== "company" && !nameAllowed(row.company, filter.companies)) return false;
  if (skip !== "holder" && !nameAllowed(row.ball || "", filter.ball)) return false;
  if (!inRange(row.due, filter.due) || !inRange(row.created, filter.created)) return false;
  if (filter.overdue === true && row.overdueDays === null) return false;
  if (filter.overdue === false && row.overdueDays !== null) return false;
  if (filter.daysOpenGreaterThan !== null && (row.daysOpen === null || row.daysOpen <= filter.daysOpenGreaterThan)) return false;
  return true;
}

function projectAllowed(row: RecordRow, filter: NameFilter) {
  return nameAllowed(row.projectName, filter);
}

function sortRows(rows: RecordRow[], sort: string) {
  const copy = [...rows];
  if (sort === "oldest") copy.sort((a, b) => (a.created || "9999").localeCompare(b.created || "9999") || a.key.localeCompare(b.key));
  else if (sort === "due") copy.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || a.key.localeCompare(b.key));
  else if (sort === "daysOpen") copy.sort((a, b) => (b.daysOpen ?? -1) - (a.daysOpen ?? -1) || a.key.localeCompare(b.key));
  else if (sort === "overdue" || sort === "count" || sort === "") {
    copy.sort((a, b) => (b.overdueDays ?? -1) - (a.overdueDays ?? -1) || a.key.localeCompare(b.key));
  }
  return copy;
}

function labeler(projects: Project[], groupBy: string): (row: RecordRow) => string {
  if ((PLACE_LEVELS as readonly string[]).includes(groupBy)) return levelLabels(projects, groupBy);
  if (groupBy === "source") {
    const files = new Map(projects.flatMap((project) => project.datasets.map((dataset) => [dataset.id, dataset.name] as const)));
    return (row) => files.get(row.datasetId) || row.source;
  }
  return (row) => groupLabel(row, groupBy);
}

function groupLabel(row: RecordRow, groupBy: string) {
  if (groupBy === "status") return meaningLabel(row.meaning);
  if (groupBy === "ball") return (row.ball || "").trim();
  if (groupBy === "trade") return row.trade;
  if (groupBy === "company") return row.company;
  if (groupBy === "project") return row.projectName;
  return row.place;
}

function groupRows(matched: RecordRow[], wider: RecordRow[], groupLabel: (row: RecordRow) => string, sort: string): { groups: GroupRow[]; values: unknown[]; ungrouped: number } {
  const groups = new Map<string, RecordRow[]>();
  let ungrouped = 0;
  for (const row of matched) {
    const label = groupLabel(row);
    if (!label) {
      ungrouped += 1;
      continue;
    }
    const list = groups.get(label) ?? [];
    list.push(row);
    groups.set(label, list);
  }
  const rows = [...groups.entries()].map(([label, items]) => ({
    label,
    count: items.length,
    total: wider.filter((row) => groupLabel(row) === label).length,
    overdue: items.filter((row) => row.overdueDays !== null).length,
    asOf: [...new Set(items.map((row) => row.asOf))].sort().at(-1) ?? "",
    source: items[0]?.source ?? "",
    color: items[0]?.color ?? "#9A9A96",
    oldest: items.map((row) => row.created || "9999").sort()[0] ?? "9999",
    due: items.map((row) => row.due || "9999").sort()[0] ?? "9999",
    daysOpen: Math.max(...items.map((row) => row.daysOpen ?? -1)),
  }));
  rows.sort((a, b) => {
    if (sort === "oldest") return a.oldest.localeCompare(b.oldest) || a.label.localeCompare(b.label);
    if (sort === "due") return a.due.localeCompare(b.due) || a.label.localeCompare(b.label);
    if (sort === "daysOpen") return b.daysOpen - a.daysOpen || a.label.localeCompare(b.label);
    if (sort === "overdue") return b.overdue - a.overdue || a.label.localeCompare(b.label);
    return b.count - a.count || a.label.localeCompare(b.label);
  });
  return {
    groups: rows.map(({ oldest: _oldest, daysOpen: _daysOpen, due: _due, ...row }) => row),
    values: rows.map((row): unknown => (sort === "oldest" ? row.oldest : sort === "due" ? row.due : sort === "daysOpen" ? row.daysOpen : sort === "overdue" ? row.overdue : row.count)),
    ungrouped,
  };
}

function trendPoints(projects: Project[], sources: RecordSource[], filter: RowFilter, useHolder: boolean): MetricError | { date: string; count: number }[] {
  const datesBySource = new Map<string, Set<string>>();
  const dates = new Map<string, number>();
  for (const project of projects) {
    if (!nameAllowed(project.name, filter.projects)) continue;
    for (const dataset of project.datasets) {
      if (!isRecordSource(dataset.preset) || !sources.includes(dataset.preset)) continue;
      const seen = datesBySource.get(dataset.preset) ?? new Set<string>();
      for (const version of dataset.versions) {
        seen.add(version.exportDate);
        const rows = filterRows(withHolders(versionRows(project, dataset, version.exportDate, version.records), useHolder), projects, filter);
        dates.set(version.exportDate, (dates.get(version.exportDate) ?? 0) + rows.length);
      }
      datesBySource.set(dataset.preset, seen);
    }
  }
  if (sources.length > 1) {
    const sets = sources.map((source) => [...(datesBySource.get(source) ?? [])].sort().join(","));
    if (new Set(sets).size > 1) {
      return error("unsupported-filter", "trend", sources.join(", "), [...new Set([...datesBySource.values()].flatMap((item) => [...item]))]);
    }
  }
  return [...dates.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, count]) => ({ date, count }));
}
