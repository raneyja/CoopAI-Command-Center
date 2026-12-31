import type { Meaning } from "../types";
import { error } from "./names";
import type { DateRange, MetricError, NameFilter } from "./types";

export const RECORD_QUERY_FIELDS = [
  "sources",
  "status",
  "places",
  "trades",
  "companies",
  "ball",
  "projects",
  "overdue",
  "daysOpenGreaterThan",
  "due",
  "created",
  "groupBy",
  "sort",
  "limit",
  "trend",
  "holderForCompany",
] as const;

export const PROGRESS_QUERY_FIELDS = [
  "trades",
  "places",
  "categories",
  "projects",
  "groupBy",
  "pace",
  "sort",
  "limit",
] as const;

export const SCHEDULE_QUERY_FIELDS = [
  "trades",
  "places",
  "projects",
  "status",
  "critical",
  "atRisk",
  "keys",
  "startsIn",
  "finishesIn",
  "groupBy",
  "sort",
  "limit",
] as const;

export const KEY_QUERY_FIELDS = ["keys", "sources"] as const;

export const PLACE_LEVELS = ["building", "hall", "level", "zone"] as const;
export const RECORD_GROUPINGS = ["place", ...PLACE_LEVELS, "trade", "company", "project", "source", "status", "ball"] as const;
export const PROGRESS_GROUPINGS = ["trade", "place", "floor", "zone", "category", "project", "detail"] as const;
export const SCHEDULE_GROUPINGS = ["trade", "place", ...PLACE_LEVELS, "project"] as const;

export const RECORD_SORTS = ["count", "oldest", "overdue", "daysOpen", "due"] as const;
export const PROGRESS_SORTS = ["behind", "ahead", "close", "percent", "percentHigh", "label"] as const;
export const SCHEDULE_SORTS = ["finish", "finishSoonest", "start", "name", "count"] as const;

const STATUS_CHOICES = ["open", "closed", "draft", "unknown", "any"];
const NAME_FILTER_KEYS = ["include", "exclude"];

export function unknownFields(query: object, allowed: readonly string[]): MetricError | null {
  for (const key of Object.keys(query)) {
    if (!allowed.includes(key)) return error("unsupported-filter", key, key, [...allowed]);
  }
  return null;
}

export function omitted(value: unknown) {
  return value === undefined || value === null || value === "";
}

export function checkBoolean(value: unknown, field: string): MetricError | boolean | undefined {
  if (value === undefined || value === null) return undefined;
  if (value === true || value === false) return value;
  return error("unsupported-filter", field, String(value), ["true", "false"]);
}

export function checkLimit(value: unknown): MetricError | number | undefined {
  if (omitted(value)) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    return error("unsupported-filter", "limit", String(value), ["1 or more"]);
  }
  return value;
}

export function checkDaysOpen(value: unknown): MetricError | number | undefined {
  if (omitted(value)) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return error("unsupported-filter", "daysOpenGreaterThan", String(value), ["0 or more"]);
  }
  return value;
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function checkRange(value: unknown, field: string): MetricError | DateRange | null {
  if (value === undefined || value === null) return null;
  const choices = ["from YYYY-MM-DD", "to YYYY-MM-DD"];
  if (typeof value !== "object" || Array.isArray(value)) return error("unsupported-filter", field, String(value), choices);
  const range: DateRange = {};
  for (const [side, date] of Object.entries(value)) {
    if ((side !== "from" && side !== "to") || !isIsoDate(date)) return error("unsupported-filter", field, `${side} ${String(date)}`, choices);
    range[side] = date;
  }
  if ((!range.from && !range.to) || (range.from && range.to && range.from > range.to)) {
    return error("unsupported-filter", field, "", choices);
  }
  return range;
}

export function inRange(date: string, range: DateRange | null) {
  if (!range) return true;
  if (!date) return false;
  return (!range.from || date >= range.from) && (!range.to || date <= range.to);
}

export function checkChoice(value: unknown, field: string, choices: readonly string[]): MetricError | string {
  if (omitted(value)) return "";
  if (typeof value !== "string" || !choices.includes(value)) {
    return error("unsupported-filter", field, String(value ?? ""), [...choices]);
  }
  return value;
}

export function checkSources(value: unknown, choices: string[], required: boolean): MetricError | string[] {
  if (value === undefined || value === null) {
    return required ? error("missing-source", "sources", "", choices) : [];
  }
  if (!Array.isArray(value)) return error("unsupported-filter", "sources", String(value), choices);
  if (value.length === 0) return error(required ? "missing-source" : "unsupported-filter", "sources", "", choices);
  const sources: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string" || !item.trim()) {
      return error("unsupported-filter", "sources", String(item ?? ""), choices);
    }
    const source = item.trim();
    if (seen.has(source)) return error("unsupported-filter", "sources", source, choices);
    seen.add(source);
    sources.push(source);
  }
  return sources;
}

export function checkKeys(value: unknown): MetricError | string[] {
  if (!Array.isArray(value) || value.length === 0) return error("missing-filter", "keys", "", []);
  const keys: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !item.trim()) return error("unsupported-filter", "keys", String(item ?? ""), []);
    keys.push(item);
  }
  return keys;
}

export function checkNameFilter(value: unknown, field: string): MetricError | NameFilter {
  if (value === undefined || value === null) return {};
  if (Array.isArray(value)) {
    const include = namesFromList(value, field, "include");
    if (!Array.isArray(include)) return include;
    return { include };
  }
  if (typeof value !== "object") return error("unsupported-filter", field, String(value), ["include", "exclude"]);
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!NAME_FILTER_KEYS.includes(key)) return error("unsupported-filter", field, key, NAME_FILTER_KEYS);
  }
  const include = record.include === undefined ? undefined : namesFromList(record.include, field, "include");
  if (include && "ok" in include) return include;
  const exclude = record.exclude === undefined ? undefined : namesFromList(record.exclude, field, "exclude");
  if (exclude && "ok" in exclude) return exclude;
  if (!include?.length && !exclude?.length) return error("unsupported-filter", field, "", ["include", "exclude"]);
  return {
    include: include?.length ? include : undefined,
    exclude: exclude?.length ? exclude : undefined,
  };
}

export function checkStatus(value: unknown): MetricError | NameFilter {
  if (value === undefined || value === null || value === "" || value === "any") return {};
  if (typeof value === "string") {
    if (!STATUS_CHOICES.includes(value) || value === "any") {
      return error("unsupported-filter", "status", value, STATUS_CHOICES);
    }
    return { include: [value as Meaning] };
  }
  return checkNameFilter(value, "status");
}

function namesFromList(value: unknown, field: string, side: string): MetricError | string[] {
  if (!Array.isArray(value)) return error("unsupported-filter", field, side, ["include", "exclude"]);
  if (value.length === 0) return error("unsupported-filter", field, side, ["a name"]);
  const names: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !item.trim()) return error("unsupported-filter", field, String(item ?? ""), ["a name"]);
    names.push(item.trim());
  }
  return names;
}
