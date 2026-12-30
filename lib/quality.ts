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
  if (current.records.length > 0 ? current.records.some((record) => record.locationRaw && !record.placeId) : Boolean(current.needsReview)) return "review";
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
    items: version.records.length > 0 ? version.records.length : (version.recordCount ?? 0),
    open: version.records.length > 0 ? version.records.filter((record) => record.meaning === "open").length : (version.openCount ?? 0),
    kind: version.current ? "current" : "history",
    reason: "",
    note: [version.label || "", version.needsScheduleReimport ? "Import this schedule again." : ""].filter(Boolean).join(" "),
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
  note: string;
};

export function qualityReport(records: ImportRecord[]) {
  const total = records.length;
  const rows: QualityRow[] = [];
  const effects: string[] = [];
  if (total === 0) return { rows, effects };

  const statusGap = records.filter((record) => record.meaning === "unknown").length;
  rows.push(row("Status", total - statusGap, total));
  if (statusGap) effects.push(countLine(statusGap, "item has a status that is not open, closed, or draft.", "items have a status that is not open, closed, or draft."));

  if (records.some((record) => record.locationRaw)) {
    const unmatched = records.filter((record) => record.locationRaw && !record.placeId).length;
    const placed = records.filter((record) => record.placeId).length;
    rows.push(row("Location", placed, total));
    if (unmatched) effects.push(countLine(unmatched, "item has a location that is not matched.", "items have a location that is not matched."));
  }

  if (records.some((record) => record.tradeRaw)) {
    const placed = records.filter((record) => record.trade).length;
    rows.push(row("Trade", placed, total));
  }

  addDate(rows, effects, records, "Due date", (record) => record.dueRaw, (record) => record.due, true);
  addDate(rows, effects, records, "Created date", (record) => record.createdRaw, (record) => record.created, false);
  addDate(rows, effects, records, "Closed date", (record) => record.closedRaw, (record) => record.closed, false);

  if (records.some((record) => record.ball)) {
    const blank = records.filter((record) => !record.ball).length;
    rows.push(row("Ball in court", total - blank, total));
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
  rows.push(row(label, usable, records.length));
  if (overdue && (blank || unread)) {
    const gap = blank + unread;
    effects.push(countLine(gap, "item has no due date, so overdue counts leave it out.", "items have no due date, so overdue counts leave them out."));
  }
}

function row(label: string, filled: number, total: number): QualityRow {
  const percent = total === 0 ? 0 : Math.round((filled / total) * 100);
  const gap = total - filled;
  const pill = filled === total ? "Complete" : filled === 0 ? "Empty" : "Incomplete";
  const note = gap === 0 ? "" : gap === 1 ? "1 item is blank or incomplete." : `${gap} items are blank or incomplete.`;
  return { label, percent, pill, tone: pill === "Complete" ? "ok" : "warn", note };
}

function countLine(count: number, one: string, many: string) {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}
