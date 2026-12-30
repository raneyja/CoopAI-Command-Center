import { queryProgress, queryRecords, querySchedule } from "./metrics";
import type {
  MetricResult,
  NameFilter,
  ProgressQuery,
  ProgressResult,
  RecordQuery,
  RecordResult,
  ScheduleQuery,
  ScheduleResult,
} from "./metrics";
import type { Project } from "./types";

export function oldChatRecords(projects: Project[], query: RecordQuery): MetricResult<RecordResult> {
  return queryRecords(projects, cleanRecords(query));
}

export function oldChatProgress(projects: Project[], query: ProgressQuery = {}): MetricResult<ProgressResult> {
  return emptyProgress(queryProgress(projects, cleanProgress(query)));
}

export function oldChatSchedule(projects: Project[], query: ScheduleQuery = {}): MetricResult<ScheduleResult> {
  return querySchedule(projects, cleanSchedule(query));
}

function cleanRecords(query: RecordQuery): RecordQuery {
  const next: RecordQuery = {};
  if (query.sources?.length) next.sources = query.sources;
  if (query.status && query.status !== "any") next.status = query.status;
  assignNames(next, "places", query.places);
  assignNames(next, "trades", query.trades);
  assignNames(next, "companies", query.companies);
  assignNames(next, "projects", query.projects);
  if (query.overdue === true) next.overdue = true;
  if (query.daysOpenGreaterThan != null) next.daysOpenGreaterThan = query.daysOpenGreaterThan;
  if (query.groupBy) next.groupBy = query.groupBy;
  if (query.sort) next.sort = query.sort;
  if (query.limit != null) next.limit = query.limit;
  if (query.trend === true) next.trend = true;
  return next;
}

function cleanProgress(query: ProgressQuery): ProgressQuery {
  const next: ProgressQuery = {};
  assignNames(next, "trades", query.trades);
  assignNames(next, "places", query.places);
  assignNames(next, "categories", query.categories);
  assignNames(next, "projects", query.projects);
  if (query.groupBy) next.groupBy = query.groupBy;
  if (query.pace) next.pace = query.pace;
  if (query.sort) next.sort = query.sort;
  if (query.limit != null) next.limit = query.limit;
  return next;
}

function cleanSchedule(query: ScheduleQuery): ScheduleQuery {
  const next: ScheduleQuery = {};
  assignNames(next, "trades", query.trades);
  assignNames(next, "places", query.places);
  assignNames(next, "projects", query.projects);
  if (query.status && query.status !== "any") next.status = query.status;
  if (query.critical === true || query.critical === false) next.critical = query.critical;
  if (query.atRisk === true || query.atRisk === false) next.atRisk = query.atRisk;
  if (query.groupBy) next.groupBy = query.groupBy;
  if (query.sort) next.sort = query.sort;
  if (query.limit != null) next.limit = query.limit;
  return next;
}

function assignNames<T extends Record<string, unknown>>(target: T, field: keyof T, value: NameFilter | string[] | undefined) {
  if (!value) return;
  if (Array.isArray(value)) {
    if (value.length) (target as Record<string, unknown>)[field as string] = value;
    return;
  }
  if (value.include?.length || value.exclude?.length) (target as Record<string, unknown>)[field as string] = value;
}

function emptyProgress(result: MetricResult<ProgressResult>): MetricResult<ProgressResult> {
  if (result.ok || result.code !== "no-data") return result;
  return {
    ok: true,
    rows: [],
    total: 0,
    keys: [],
    sources: [],
    asOf: "",
    filters: {
      sources: [],
      status: {},
      places: {},
      trades: {},
      companies: {},
      categories: {},
      projects: {},
      overdue: null,
      daysOpenGreaterThan: null,
      groupBy: "",
      sort: "",
      limit: null,
      critical: null,
      atRisk: null,
      pace: "",
    },
    single: false,
    missing: [],
    leftOut: 0,
    groupsLeftOut: 0,
    rowsInGroupsLeftOut: 0,
  };
}
