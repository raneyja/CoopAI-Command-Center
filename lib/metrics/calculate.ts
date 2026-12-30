import { daysBetween, error } from "./names";
import type { MetricResult } from "./types";
import { checkChoice, unknownFields } from "./validate";

export const OPERATIONS = ["sum", "difference", "percent", "daysBetween"] as const;

export type CalculateQuery = {
  operation: (typeof OPERATIONS)[number];
  values?: number[];
  dates?: string[];
};

const round = (value: number) => Math.round(value * 10) / 10;

function isDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

/**
 * Arithmetic over values other calculations returned.
 * difference = first minus second. percent = first as a share of second. daysBetween = second date minus first.
 */
export function calculate(query: CalculateQuery): MetricResult<{ operation: string; value: number }> {
  const extra = unknownFields(query, ["operation", "values", "dates"]);
  if (extra) return extra;
  const operation = checkChoice(query.operation, "operation", OPERATIONS);
  if (typeof operation !== "string") return operation;
  if (!operation) return error("missing-filter", "operation", "", [...OPERATIONS]);

  if (operation === "daysBetween") {
    if (query.values !== undefined) return error("unsupported-filter", "values", "", ["dates"]);
    const dates = query.dates;
    if (!Array.isArray(dates) || dates.length !== 2 || !dates.every(isDate)) {
      return error("unsupported-filter", "dates", "", ["two YYYY-MM-DD dates"]);
    }
    return { ok: true, operation, value: daysBetween(dates[0]!, dates[1]!) };
  }

  if (query.dates !== undefined) return error("unsupported-filter", "dates", "", ["values"]);
  const values = query.values;
  if (!Array.isArray(values) || values.length < 2 || !values.every((value) => typeof value === "number" && Number.isFinite(value))) {
    return error("unsupported-filter", "values", "", ["two or more numbers"]);
  }
  if (operation === "sum") {
    return { ok: true, operation, value: Math.round(values.reduce((sum, value) => sum + value, 0) * 100) / 100 };
  }
  if (values.length !== 2) return error("unsupported-filter", "values", "", ["exactly two numbers"]);
  const [a, b] = values as [number, number];
  if (operation === "difference") return { ok: true, operation, value: Math.round((a - b) * 100) / 100 };
  if (b === 0) return error("no-data", "values", "0", []);
  return { ok: true, operation, value: round((a / b) * 100) };
}
