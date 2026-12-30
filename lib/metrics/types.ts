import type { Meaning, PresetId } from "../types";

export const RECORD_SOURCES = ["procore-rfi", "procore-punch", "acc-issues", "cxalloy-issues"] as const;
export type RecordSource = (typeof RECORD_SOURCES)[number];

export type MetricErrorCode = "unknown-name" | "missing-source" | "unsupported-filter" | "missing-filter" | "no-data" | "needs-reimport";

export type MetricError = {
  ok: false;
  code: MetricErrorCode;
  filter: string;
  name: string;
  choices: string[];
};

export type MetricOk<T> = { ok: true } & T;

export type MetricResult<T> = MetricOk<T> | MetricError;

export type NameFilter = {
  include?: string[];
  exclude?: string[];
};

/** Inclusive ISO date bounds. Either side may be left out. */
export type DateRange = {
  from?: string;
  to?: string;
};

export type AppliedFilters = {
  ball?: NameFilter;
  ranges?: Record<string, DateRange>;
  keys?: string[];
  sources: string[];
  status: NameFilter;
  places: NameFilter;
  trades: NameFilter;
  companies: NameFilter;
  categories: NameFilter;
  projects: NameFilter;
  overdue: boolean | null;
  daysOpenGreaterThan: number | null;
  groupBy: string;
  sort: string;
  limit: number | null;
  critical: boolean | null;
  atRisk: boolean | null;
  pace: string;
};

export type SourceInfo = {
  projectId: string;
  projectName: string;
  datasetId: string;
  preset: PresetId;
  name: string;
  asOf: string;
  calculations: string[];
};

export type ProjectDescription = {
  projects: { id: string; name: string }[];
  sources: SourceInfo[];
  places: string[];
  trades: string[];
  companies: string[];
  categories: string[];
  progressPlaces: string[];
  ball: string[];
  placeLevels: string[];
};

export type RecordRow = {
  projectId: string;
  projectName: string;
  datasetId: string;
  preset: PresetId;
  source: string;
  color: string;
  asOf: string;
  key: string;
  title: string;
  meaning: Meaning;
  place: string;
  placeId: string;
  locationRaw: string;
  trade: string;
  company: string;
  ball: string;
  due: string;
  created: string;
  statusRaw: string;
  overdueDays: number | null;
  daysOpen: number | null;
};

export type GroupRow = {
  label: string;
  count: number;
  total: number;
  overdue: number;
  asOf: string;
  source: string;
  color: string;
};

export type RecordQuery = {
  sources?: string[];
  status?: Meaning | "any" | NameFilter;
  places?: NameFilter | string[];
  trades?: NameFilter | string[];
  companies?: NameFilter | string[];
  ball?: NameFilter | string[];
  projects?: NameFilter | string[];
  overdue?: boolean;
  daysOpenGreaterThan?: number | null;
  due?: DateRange;
  created?: DateRange;
  groupBy?: "place" | "building" | "hall" | "level" | "zone" | "trade" | "company" | "project" | "source" | "status" | "ball" | "";
  sort?: "count" | "oldest" | "overdue" | "daysOpen" | "due" | "";
  limit?: number | null;
  trend?: boolean;
};

export type RecordResult = {
  rows: RecordRow[];
  groups: GroupRow[];
  trend: { date: string; count: number }[];
  total: number;
  overdue: number;
  keys: string[];
  sources: SourceInfo[];
  asOf: string;
  filters: AppliedFilters;
  missingDue: number;
  missingCreated: number;
  ungrouped: number;
  missingKeys: string[];
  leftOut: number;
  groupsLeftOut: number;
  rowsInGroupsLeftOut: number;
};

export type ProgressRow = {
  projectId: string;
  projectName: string;
  datasetId: string;
  key: string;
  label: string;
  trade: string;
  place: string;
  category: string;
  installed: number | null;
  total: number | null;
  unit: string;
  installedPct: number | null;
  plannedPct: number | null;
  days: number | null;
  reportDate: string;
  source: string;
};

export type ProgressQuery = {
  trades?: NameFilter | string[];
  places?: NameFilter | string[];
  categories?: NameFilter | string[];
  projects?: NameFilter | string[];
  groupBy?: "trade" | "place" | "floor" | "zone" | "category" | "project" | "detail" | "";
  pace?: "behind" | "ahead" | "";
  sort?: "behind" | "ahead" | "close" | "percent" | "percentHigh" | "label" | "";
  limit?: number | null;
};

export type ProgressResult = {
  rows: ProgressRow[];
  total: number;
  keys: string[];
  sources: SourceInfo[];
  asOf: string;
  filters: AppliedFilters;
  single: boolean;
  missing: string[];
  leftOut: number;
  groupsLeftOut: number;
  rowsInGroupsLeftOut: number;
};

export type ActivityRow = {
  projectId: string;
  projectName: string;
  datasetId: string;
  key: string;
  title: string;
  trade: string;
  place: string;
  placeId: string;
  locationRaw: string;
  statusRaw: string;
  meaning: Meaning;
  start: string;
  finish: string;
  plannedStart: string;
  plannedFinish: string;
  baselineFinish: string;
  totalFloat: number | null;
  critical: boolean;
  atRisk: boolean;
  companyRaw: string;
  asOf: string;
  source: string;
};

export type FinishGroup = {
  label: string;
  start: string;
  finish: string;
  plannedStart: string;
  plannedFinish: string;
  baselineFinish: string;
  count: number;
};

export type ScheduleQuery = {
  trades?: NameFilter | string[];
  places?: NameFilter | string[];
  projects?: NameFilter | string[];
  status?: Meaning | "any" | NameFilter;
  critical?: boolean;
  atRisk?: boolean;
  keys?: string[];
  startsIn?: DateRange;
  finishesIn?: DateRange;
  groupBy?: "trade" | "place" | "building" | "hall" | "level" | "zone" | "project" | "";
  sort?: "finish" | "finishSoonest" | "start" | "name" | "";
  limit?: number | null;
};

export type ScheduleResult = {
  rows: ActivityRow[];
  groups: FinishGroup[];
  start: string;
  finish: string;
  plannedStart: string;
  plannedFinish: string;
  baselineFinish: string;
  total: number;
  keys: string[];
  sources: SourceInfo[];
  asOf: string;
  dataDate: string;
  filters: AppliedFilters;
  ungrouped: number;
  leftOut: number;
  groupsLeftOut: number;
  rowsInGroupsLeftOut: number;
  baselineChecked: boolean;
  baselineNote: string;
};

export type KeyQuery = {
  keys: string[];
  sources: string[];
};
