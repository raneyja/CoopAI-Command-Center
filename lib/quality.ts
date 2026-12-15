import type { Dataset, ImportRecord } from "./types";

export const STALE_DAYS = 21;

export function isoToday(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function daysAfter(start: string, end: string) {
  const from = Date.parse(`${start}T00:00:00Z`);
  const to = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.round((to - from) / 86400000);
}

export type SourceState = "current" | "old" | "review";

export function sourceState(dataset: Dataset, today: string): SourceState {
  const current = dataset.versions.find((version) => version.current);
  if (!current) return "review";
  if (current.records.some((record) => record.locationRaw && !record.placeId)) return "review";
  if (daysAfter(current.exportDate, today) > STALE_DAYS) return "old";
  return "current";
}

export function sourceStateLabel(state: SourceState) {
  if (state === "old") return "21 days old";
  if (state === "review") return "Needs review";
  return "Current";
}

export type HistoryRow = {
  id: string;
  exportDate: string;
  by: string;
  items: number | null;
  open: number | null;
  kind: "current" | "history" | "rejected";
  reason: string;
  note: string;
};

export function historyRows(dataset: Dataset): HistoryRow[] {
  const accepted: (HistoryRow & { sort: string })[] = dataset.versions.map((version) => ({
    id: version.id,
    exportDate: version.exportDate,
    by: version.acceptedBy,
    items: version.records.length,
    open: version.records.filter((record) => record.meaning === "open").length,
    kind: version.current ? "current" : "history",
    reason: "",
    note: version.label || "",
    sort: `${version.exportDate}T${version.acceptedAt}`,
  }));
  const rejected = dataset.rejections.map((item) => ({
    id: item.id,
    exportDate: item.exportDate,
    by: item.rejectedBy,
    items: null,
    open: null,
    kind: "rejected" as const,
    reason: item.reason,
    note: "",
    sort: `${item.exportDate}T${item.rejectedAt}`,
  }));
  return [...accepted, ...rejected]
    .sort((a, b) => b.sort.localeCompare(a.sort))
    .map(({ sort: _sort, ...row }) => row);
}

export type QualityRow = {
  label: string;
  percent: number;
  pill: string;
  tone: "ok" | "warn";
};

export function qualityReport(records: ImportRecord[]) {
  const total = records.length;
  const rows: QualityRow[] = [];
  const effects: string[] = [];
  if (total === 0) return { rows, effects };

  const statusGap = records.filter((record) => record.meaning === "unknown").length;
  rows.push(row("Status", total - statusGap, total, statusGap ? `${statusGap} unknown` : "Complete"));
  if (statusGap) effects.push(countLine(statusGap, "item has a status that is not open, closed, or draft.", "items have a status that is not open, closed, or draft."));

  if (records.some((record) => record.locationRaw)) {
    const unmatched = records.filter((record) => record.locationRaw && !record.placeId).length;
    const placed = records.filter((record) => record.placeId).length;
    rows.push(row("Location", placed, total, unmatched ? countWord(unmatched, "not matched") : "Complete"));
    if (unmatched) effects.push(countLine(unmatched, "item has a location that is not matched.", "items have a location that is not matched."));
  }

  if (records.some((record) => record.tradeRaw)) {
    const unmatched = records.filter((record) => record.tradeRaw && !record.trade).length;
    const placed = records.filter((record) => record.trade).length;
    rows.push(row("Trade", placed, total, unmatched ? countWord(unmatched, "not matched") : "Complete"));
  }

  addDate(rows, effects, records, "Due date", (record) => record.dueRaw, (record) => record.due, true);
  addDate(rows, effects, records, "Created date", (record) => record.createdRaw, (record) => record.created, false);
  addDate(rows, effects, records, "Closed date", (record) => record.closedRaw, (record) => record.closed, false);

  if (records.some((record) => record.ball)) {
    const blank = records.filter((record) => !record.ball).length;
    rows.push(row("Ball in court", total - blank, total, blank ? countWord(blank, "blank") : "Complete"));
    if (blank) effects.push(countLine(blank, "item has no one named, so who owes what leaves it out.", "items have no one named, so who owes what leaves them out."));
  }

  return { rows, effects };
}

function addDate(
  rows: QualityRow[],
  effects: string[],
  records: ImportRecord[],
  label: string,
  rawOf: (record: ImportRecord) => string,
  parsedOf: (record: ImportRecord) => string | null,
  overdue: boolean,
) {
  if (!records.some((record) => rawOf(record))) return;
  const blank = records.filter((record) => !rawOf(record)).length;
  const unread = records.filter((record) => rawOf(record) && !parsedOf(record)).length;
  const usable = records.filter((record) => parsedOf(record)).length;
  const pill = unread ? countWord(unread, "not read") : blank ? countWord(blank, "blank") : "Complete";
  rows.push(row(label, usable, records.length, pill));
  if (overdue && (blank || unread)) {
    const gap = blank + unread;
    effects.push(countLine(gap, "item has no due date, so overdue counts leave it out.", "items have no due date, so overdue counts leave them out."));
  }
}

function row(label: string, filled: number, total: number, pill: string): QualityRow {
  const percent = total === 0 ? 0 : Math.round((filled / total) * 100);
  return { label, percent, pill, tone: percent === 100 ? "ok" : "warn" };
}

function countWord(count: number, word: string) {
  return `${count} ${word}`;
}

function countLine(count: number, one: string, many: string) {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}
