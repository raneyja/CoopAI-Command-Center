let frozen: Date | null = null;

export function clockNow() {
  if (frozen) return new Date(frozen);
  const named = process.env.COOPAI_NOW?.trim() ?? "";
  if (named) {
    const parsed = new Date(named.length === 10 ? `${named}T12:00:00.000Z` : named);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

export function clockToday() {
  return clockNow().toISOString().slice(0, 10);
}

export function setClock(value: Date | string | null) {
  if (value == null || value === "") {
    frozen = null;
    return;
  }
  const parsed = typeof value === "string" ? new Date(value.length === 10 ? `${value}T12:00:00.000Z` : value) : new Date(value);
  frozen = Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function addMonths(from: Date, months: number) {
  const date = new Date(from);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date;
}

export function daysBetween(from: string, to: string) {
  const start = Date.parse(`${from}T00:00:00.000Z`);
  const end = Date.parse(`${to}T00:00:00.000Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86400000);
}
