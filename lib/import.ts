import { doxelPair, doxelPairs, doxelPlaceKey, matchDoxelPlace } from "./doxel-places";
import { matchConfirmedDoxel } from "./place-setup";
import { cleanName, fillPlace, locationUnconfirmed, matchCompany } from "./locations";
import { knownName } from "./name-match";
import { presetMeaning, presetUse } from "./presets";
import type {
  ColumnChoice,
  ColumnPick,
  ColumnUse,
  Dataset,
  DateOrder,
  Fail,
  ImportDraft,
  ImportRecord,
  Meaning,
  Ok,
  PresetId,
  Project,
  ValueChoice,
} from "./types";
import { COLUMN_USES } from "./types";

const USES = new Set<string>(COLUMN_USES);

export function useLabel(use: ColumnPick) {
  switch (use) {
    case "number":
      return "Item number";
    case "title":
      return "Title";
    case "status":
      return "Status";
    case "location":
      return "Location";
    case "trade":
      return "Trade";
    case "company":
      return "Company";
    case "ball":
      return "Ball in court";
    case "due":
      return "Due date";
    case "created":
      return "Created date";
    case "closed":
      return "Closed date";
    case "report":
      return "Report date";
    case "category":
      return "Category";
    case "floor":
      return "Floor";
    case "zone":
      return "Zone";
    case "installed":
      return "Quantity installed";
    case "total":
      return "Quantity total";
    case "unit":
      return "Unit";
    case "percent":
      return "Percent complete";
    case "planned":
      return "Planned percent complete";
    case "ahead":
      return "Days ahead or behind";
    case "start":
      return "Start";
    case "finish":
      return "Finish";
    case "plannedStart":
      return "Planned start";
    case "plannedFinish":
      return "Planned finish";
    case "actualFinish":
      return "Actual finish";
    case "baselineFinish":
      return "Baseline finish";
    case "float":
      return "Total float";
    case "critical":
      return "Critical";
    case "dataDate":
      return "Data date";
    case "scheduledFinish":
      return "Scheduled finish";
    case "skip":
      return "Not used";
    default:
      return "Choose";
  }
}

export function meaningLabel(meaning: Meaning) {
  if (meaning === "open") return "Open";
  if (meaning === "closed") return "Closed";
  if (meaning === "draft") return "Draft";
  return "Unknown";
}

export function isDateOrder(value: string): value is DateOrder {
  return value === "mdy" || value === "dmy";
}

export function isMeaning(value: string): value is Meaning {
  return value === "open" || value === "closed" || value === "draft" || value === "unknown";
}

export function isColumnPick(value: string): value is ColumnPick {
  return value === "skip" || value === "" || USES.has(value);
}

export function datasetName(value: string): { ok: true; name: string } | Fail {
  const name = cleanName(value);
  if (!name) return { ok: false, code: "need-import-name" };
  if (name.length > 80) return { ok: false, code: "short-name" };
  return { ok: true, name };
}

export function missingRequiredHeader(headers: string[], saved: Dataset | null) {
  if (!saved) return "";
  for (const use of ["number", "status"] as const) {
    const header = saved.columns.find((column) => column.use === use)?.header;
    if (header && !headers.includes(header)) return useLabel(use);
  }
  return "";
}

export function columnsFor(headers: string[], saved: Dataset | null, preset: PresetId = ""): ColumnChoice[] {
  const used = new Set<string>();
  return headers.map((header) => {
    const prior = saved?.columns.find((column) => column.header === header);
    const pick = prior ? prior.use : guessFor(header, preset);
    if (pick && pick !== "skip") {
      if (used.has(pick)) return { header, use: "" };
      used.add(pick);
    }
    return { header, use: pick ?? "" };
  });
}

export function columnGate(columns: ColumnChoice[], preset: PresetId = ""): Ok | Fail {
  if (columns.some((column) => column.use === "")) return { ok: false, code: "need-choice" };
  const uses = columns.map((column) => column.use).filter((use) => use !== "skip");
  if (preset === "doxel-progress") {
    for (const use of ["report", "trade", "category", "floor", "zone", "installed", "total", "unit", "percent", "planned", "ahead"] as const) {
      if (!uses.includes(use)) return { ok: false, code: "need-choice" };
    }
  } else if (preset === "p6-schedule") {
    for (const use of ["number", "title", "status", "location", "trade", "company", "start", "finish", "percent", "float", "critical", "dataDate", "scheduledFinish"] as const) {
      if (!uses.includes(use)) return { ok: false, code: "need-choice" };
    }
  } else {
    if (!uses.includes("number")) return { ok: false, code: "need-number" };
    if (!uses.includes("status")) return { ok: false, code: "need-status" };
  }
  const seen = new Set<string>();
  for (const use of uses) {
    if (seen.has(use)) return { ok: false, code: "dup-use", name: useLabel(use) };
    seen.add(use);
  }
  return { ok: true };
}

export function columnCounts(columns: ColumnChoice[]) {
  return {
    matched: columns.filter((column) => column.use !== "" && column.use !== "skip").length,
    needs: columns.filter((column) => column.use === "").length,
    unused: columns.filter((column) => column.use === "skip").length,
  };
}

export type PlaceOption = { id: string; label: string };

export function placeOptions(project: Project): PlaceOption[] {
  const byId = new Map(project.locations.map((place) => [place.id, place]));
  const labelOf = (id: string) => {
    const names: string[] = [];
    const seen = new Set<string>();
    let current = byId.get(id);
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      names.push(current.name);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return names.reverse().join(" · ");
  };
  return project.locations
    .map((place) => ({ id: place.id, label: labelOf(place.id) }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
}

export type ValueRow = { raw: string; label?: string; count: number; resolved: string; needs: boolean; gap?: string };

export function valueRows(
  draft: ImportDraft,
  project: Project,
  saved: Dataset | null,
  kind: "places" | "statuses" | "trades" | "companies",
): ValueRow[] {
  const counts = new Map<string, number>();
  const labels = new Map<string, string>();
  if (kind === "places" && draft.preset === "doxel-progress") {
    for (const pair of doxelPairs(draft)) {
      counts.set(pair.raw, pair.count);
      labels.set(pair.raw, pair.label);
    }
  } else {
    const index = draft.columns.findIndex((column) => column.use === (kind === "places" ? "location" : kind === "statuses" ? "status" : kind === "trades" ? "trade" : "company"));
    if (index >= 0) {
      for (const row of draft.rows) {
        const raw = (row[index] ?? "").trim();
        if (!raw) continue;
        if (draft.preset === "doxel-progress" && kind === "trades" && raw.toLowerCase() === "overall") continue;
        counts.set(raw, (counts.get(raw) ?? 0) + 1);
      }
    }
  }
  const options = placeOptions(project);
  const rows = [...counts.entries()].map(([raw, count]) => {
    const resolved = resolveOne(draft, saved, kind, raw, project, options);
    return { raw, label: labels.get(raw), count, resolved, needs: resolved === "" };
  });
  rows.sort((a, b) => Number(b.needs) - Number(a.needs) || b.count - a.count || a.raw.localeCompare(b.raw));
  return rows;
}

export function unresolvedValues(draft: ImportDraft, project: Project, saved: Dataset | null) {
  return (["places", "statuses", "trades", "companies"] as const).reduce(
    (sum, kind) => sum + valueRows(draft, project, saved, kind).filter((row) => row.needs).length,
    0,
  );
}

// Two-digit years are read as 2000 through 2099. 26 is 2026, and 00 is 2000.
export function centuryYear(year: string) {
  if (/^\d{4}$/.test(year)) return year;
  if (/^\d{2}$/.test(year)) return `20${year}`;
  return "";
}

export function parseStoredDate(raw: string, order: DateOrder) {
  const text = raw.trim();
  if (!text) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso && calendar(iso[1], iso[2], iso[3])) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const named = /^(\d{1,2})[\s\-]+([A-Za-z]{3})[\s\-,]+(\d{2}|\d{4})$/.exec(text);
  if (named) {
    const month = months.indexOf(named[2].toLowerCase()) + 1;
    const year = centuryYear(named[3]);
    if (month > 0 && year && calendar(year, String(month), named[1])) {
      return `${year}-${String(month).padStart(2, "0")}-${named[1].padStart(2, "0")}`;
    }
  }
  const monthFirst = /^([A-Za-z]{3})\s+(\d{1,2}),?\s+(\d{2}|\d{4})$/.exec(text);
  if (monthFirst) {
    const month = months.indexOf(monthFirst[1].toLowerCase()) + 1;
    const year = centuryYear(monthFirst[3]);
    if (month > 0 && year && calendar(year, String(month), monthFirst[2])) {
      return `${year}-${String(month).padStart(2, "0")}-${monthFirst[2].padStart(2, "0")}`;
    }
  }
  const parts = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})$/.exec(text);
  if (!parts) return null;
  const year = centuryYear(parts[3]);
  if (!year) return null;
  const month = order === "mdy" ? parts[1] : parts[2];
  const day = order === "mdy" ? parts[2] : parts[1];
  return calendar(year, month, day) ? `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}` : null;
}

export function fillStoredDates(record: ImportRecord, order: DateOrder) {
  if (record.dueRaw && !record.due) record.due = parseStoredDate(record.dueRaw, order);
  if (record.createdRaw && !record.created) record.created = parseStoredDate(record.createdRaw, order);
  if (record.closedRaw && !record.closed) record.closed = parseStoredDate(record.closedRaw, order);
  if (record.createdRaw && !record.reportDate && record.reportDate !== undefined) {
    record.reportDate = parseStoredDate(record.createdRaw, order);
  }
  if (record.startRaw && !record.start) record.start = parseStoredDate(record.startRaw, order);
  if (record.finishRaw && !record.finish) record.finish = parseStoredDate(record.finishRaw, order);
  if (record.plannedStartRaw && !record.plannedStart) record.plannedStart = parseStoredDate(record.plannedStartRaw, order);
  if (record.plannedFinishRaw && !record.plannedFinish) record.plannedFinish = parseStoredDate(record.plannedFinishRaw, order);
  if (record.actualFinishRaw && !record.actualFinish) record.actualFinish = parseStoredDate(record.actualFinishRaw, order);
  if (record.baselineFinishRaw && !record.baselineFinish) record.baselineFinish = parseStoredDate(record.baselineFinishRaw, order);
  if (record.dataDateRaw && !record.dataDate) record.dataDate = parseStoredDate(record.dataDateRaw, order);
  if (record.scheduledFinishRaw && !record.scheduledFinish) record.scheduledFinish = parseStoredDate(record.scheduledFinishRaw, order);
  return record;
}

export function importResumePath(projectId: string, leftAt?: string) {
  if (leftAt === "columns") return `/projects/${projectId}/sources/import/columns`;
  if (leftAt === "places") return `/projects/${projectId}/sources/import/places`;
  if (leftAt === "values") return `/projects/${projectId}/sources/import/values`;
  if (leftAt === "review") return `/projects/${projectId}/sources/import/review`;
  return `/projects/${projectId}/sources/import`;
}

export function longDate(iso: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[Number(match[2]) - 1]} ${Number(match[3])}, ${match[1]}`;
}

export type Review = {
  items: number;
  open: number;
  locationMiss: number;
  statuses: { raw: string; meaning: Meaning; count: number }[];
  conflicts: number;
  blankKeys: number;
  badDates: number;
  noLocationColumn: boolean;
  olderThan: string | null;
  replacesSameDate: boolean;
  added: number;
  closedSince: number;
  gone: number;
  previousDate: string | null;
  records: ImportRecord[];
};

export function reviewImport(project: Project, draft: ImportDraft, saved: Dataset | null): Review {
  const records = buildRecords(project, draft, saved);
  const current = saved?.versions.find((version) => version.current) ?? null;
  const previous = new Map((current?.records ?? []).map((record) => [record.key, record]));
  let added = 0;
  let closedSince = 0;
  const seen = new Set<string>();
  for (const record of records) {
    if (!record.key) continue;
    seen.add(record.key);
    const prior = previous.get(record.key);
    if (!prior) added += 1;
    else if (prior.meaning !== "closed" && record.meaning === "closed") closedSince += 1;
  }
  let gone = 0;
  for (const key of previous.keys()) if (key && !seen.has(key)) gone += 1;
  const statuses = new Map<string, { raw: string; meaning: Meaning; count: number }>();
  for (const record of records) {
    const raw = record.conflicts.includes("Status") ? "Does not agree" : record.statusRaw || "—";
    const key = `${raw}\t${record.meaning}`;
    const row = statuses.get(key) ?? { raw, meaning: record.meaning, count: 0 };
    row.count += 1;
    statuses.set(key, row);
  }
  const same = current?.exportDate === draft.exportDate;
  const older = Boolean(current && draft.exportDate < current.exportDate);
  let badDates = 0;
  for (const record of records) {
    if (record.dueRaw && !record.due) badDates += 1;
    if (record.createdRaw && !record.created) badDates += 1;
    if (record.closedRaw && !record.closed) badDates += 1;
    if (record.startRaw && !record.start) badDates += 1;
    if (record.finishRaw && !record.finish) badDates += 1;
    if (record.plannedStartRaw && !record.plannedStart) badDates += 1;
    if (record.plannedFinishRaw && !record.plannedFinish) badDates += 1;
    if (record.actualFinishRaw && !record.actualFinish) badDates += 1;
    if (record.baselineFinishRaw && !record.baselineFinish) badDates += 1;
    if (record.dataDateRaw && !record.dataDate) badDates += 1;
    if (record.scheduledFinishRaw && !record.scheduledFinish) badDates += 1;
  }
  return {
    items: records.length,
    open: records.filter((record) => record.meaning === "open").length,
    locationMiss: records.filter((record) => record.locationRaw && !record.placeId).length,
    statuses: [...statuses.values()].sort((a, b) => b.count - a.count || a.raw.localeCompare(b.raw)),
    conflicts: records.filter((record) => record.conflicts.length > 0).length,
    blankKeys: records.filter((record) => !record.key).length,
    badDates,
    noLocationColumn: !draft.columns.some((column) => column.use === "location" || column.use === "floor" || column.use === "zone"),
    olderThan: older && current ? current.exportDate : null,
    replacesSameDate: same,
    added: current ? added : 0,
    closedSince: current ? closedSince : 0,
    gone: current ? gone : 0,
    previousDate: current?.exportDate ?? null,
    records,
  };
}

export function reviewLines(review: Review) {
  const lines: string[] = [];
  if (review.olderThan) {
    lines.push(`This export is older than the current one from ${longDate(review.olderThan)}.`);
  }
  if (review.replacesSameDate) lines.push("An import from this export date is already here. Accepting replaces it.");
  if (review.previousDate && (review.added || review.closedSince || review.gone)) {
    const bits = [];
    if (review.added) bits.push(`${review.added} new`);
    if (review.closedSince) bits.push(`${review.closedSince} closed since then`);
    if (review.gone) bits.push(`${review.gone} no longer in the file`);
    lines.push(`Compared with the ${longDate(review.previousDate)} import: ${bits.join(", ")}.`);
  }
  if (review.conflicts) {
    lines.push(
      review.conflicts === 1
        ? "1 item shares a number and does not agree. The parts that differ are left unknown."
        : `${review.conflicts} items share a number and do not agree. The parts that differ are left unknown.`,
    );
  }
  if (review.blankKeys) {
    lines.push(
      review.blankKeys === 1
        ? "1 item has no number, so it stays on its own."
        : `${review.blankKeys} items have no number, so they stay on their own.`,
    );
  }
  if (review.badDates) {
    lines.push(
      review.badDates === 1 ? "1 date could not be read." : `${review.badDates} dates could not be read.`,
    );
  }
  if (review.noLocationColumn) lines.push("No location column was chosen.");
  return lines;
}

export function savedChoices(rows: ValueRow[], posted: { raw: string; to: string }[]): ValueChoice[] {
  const allowed = new Set(rows.map((row) => row.raw));
  const choices: ValueChoice[] = [];
  for (const pair of posted) {
    if (!allowed.has(pair.raw) || !pair.to) continue;
    choices.push({ raw: pair.raw, to: pair.to });
  }
  return choices;
}

function buildRecords(project: Project, draft: ImportDraft, saved: Dataset | null): ImportRecord[] {
  const index = new Map<ColumnUse, number>();
  draft.columns.forEach((column, at) => {
    if (column.use && column.use !== "skip" && !index.has(column.use)) index.set(column.use, at);
  });
  if (draft.preset === "doxel-progress") return draft.rows.map((row) => doxelRecord(row, draft, saved, project, index));
  const options = placeOptions(project);
  const groups = new Map<string, string[][]>();
  const blanks: string[][] = [];
  for (const row of draft.rows) {
    const key = cell(row, index.get("number"));
    if (!key) blanks.push(row);
    else {
      const list = groups.get(key) ?? [];
      list.push(row);
      groups.set(key, list);
    }
  }
  const records: ImportRecord[] = [];
  for (const [key, rows] of groups) records.push(toRecord(key, rows, draft, saved, project, options, index));
  for (const row of blanks) records.push(toRecord("", [row], draft, saved, project, options, index));
  return records;
}

function toRecord(
  key: string,
  rows: string[][],
  draft: ImportDraft,
  saved: Dataset | null,
  project: Project,
  options: PlaceOption[],
  index: Map<ColumnUse, number>,
): ImportRecord {
  const same = rows.every((row) => row.join("\0") === rows[0].join("\0"));
  const conflicts: string[] = [];
  const rawOf = (use: ColumnUse) => {
    const at = index.get(use);
    if (at === undefined) return "";
    const values = [...new Set(rows.map((row) => cell(row, at)))];
    if (!same && values.length > 1) {
      conflicts.push(useLabel(use));
      return "";
    }
    return values[0] ?? "";
  };
  const statusRaw = rawOf("status");
  const locationRaw = rawOf("location");
  const tradeRaw = rawOf("trade");
  const companyRaw = rawOf("company");
  const dueRaw = rawOf("due");
  const createdRaw = rawOf("created");
  const closedRaw = rawOf("closed");
  const statusTo = statusRaw ? resolveOne(draft, saved, "statuses", statusRaw, project, options) : "";
  const meaning: Meaning = isMeaning(statusTo) ? statusTo : "unknown";
  const placeTo = locationRaw ? resolveOne(draft, saved, "places", locationRaw, project, options) : "";
  const tradeTo = tradeRaw ? resolveOne(draft, saved, "trades", tradeRaw, project, options) : "";
  const companyTo = companyRaw ? resolveOne(draft, saved, "companies", companyRaw, project, options) : "";
  const originals = (same ? [rows[0]] : rows).map((row) => {
    const original: Record<string, string> = {};
    draft.headers.forEach((header, at) => {
      original[header] = row[at] ?? "";
    });
    return original;
  });
  return {
    key,
    title: rawOf("title"),
    statusRaw,
    meaning: conflicts.includes("Status") ? "unknown" : meaning,
    locationRaw,
    placeId: placeTo && options.some((option) => option.id === placeTo) ? placeTo : null,
    tradeRaw,
    trade: tradeTo && project.trades.includes(tradeTo) ? tradeTo : null,
    companyRaw,
    company: companyTo && project.companies.includes(companyTo) ? companyTo : null,
    ball: rawOf("ball"),
    due: dueRaw ? parseStoredDate(dueRaw, draft.dateOrder) : null,
    dueRaw,
    created: createdRaw ? parseStoredDate(createdRaw, draft.dateOrder) : null,
    createdRaw,
    closed: closedRaw ? parseStoredDate(closedRaw, draft.dateOrder) : null,
    closedRaw,
    conflicts,
    originals,
    ...scheduleFields(rawOf, draft.dateOrder),
  };
}

function scheduleFields(rawOf: (use: ColumnUse) => string, order: DateOrder) {
  const startRaw = rawOf("start");
  const finishRaw = rawOf("finish");
  const plannedStartRaw = rawOf("plannedStart");
  const plannedFinishRaw = rawOf("plannedFinish");
  const actualRaw = rawOf("actualFinish");
  const baselineRaw = rawOf("baselineFinish");
  const dataRaw = rawOf("dataDate");
  const scheduledRaw = rawOf("scheduledFinish");
  const criticalRaw = rawOf("critical").trim().toLowerCase();
  if (!startRaw && !finishRaw && !plannedStartRaw && !plannedFinishRaw && !dataRaw && !scheduledRaw && !rawOf("float") && !criticalRaw) return {};
  return {
    start: startRaw ? parseStoredDate(startRaw, order) : null,
    finish: finishRaw ? parseStoredDate(finishRaw, order) : null,
    plannedStart: plannedStartRaw ? parseStoredDate(plannedStartRaw, order) : null,
    plannedFinish: plannedFinishRaw ? parseStoredDate(plannedFinishRaw, order) : null,
    actualFinish: actualRaw ? parseStoredDate(actualRaw, order) : null,
    baselineFinish: baselineRaw ? parseStoredDate(baselineRaw, order) : null,
    percentComplete: numberOf(rawOf("percent")),
    totalFloat: numberOf(rawOf("float")),
    critical: criticalRaw === "yes" || criticalRaw === "y" || criticalRaw === "true" || criticalRaw === "1",
    dataDate: dataRaw ? parseStoredDate(dataRaw, order) : null,
    scheduledFinish: scheduledRaw ? parseStoredDate(scheduledRaw, order) : null,
    startRaw,
    finishRaw,
    plannedStartRaw,
    plannedFinishRaw,
    actualFinishRaw: actualRaw,
    baselineFinishRaw: baselineRaw,
    dataDateRaw: dataRaw,
    scheduledFinishRaw: scheduledRaw,
  };
}

function resolveOne(
  draft: ImportDraft,
  saved: Dataset | null,
  kind: "places" | "statuses" | "trades" | "companies",
  raw: string,
  project: Project,
  options: PlaceOption[],
) {
  if (kind === "places" && locationUnconfirmed(raw)) return "";
  const posted = draft[kind].find((choice) => choice.raw === raw);
  if (draft.valuesConfirmed || posted) return posted?.to ?? "";
  const kept = saved?.[kind].find((choice) => choice.raw === raw)?.to;
  if (kept) return kept;
  if (kind === "statuses") return presetMeaning(draft.preset || "", raw) || exactMeaning(raw) || "";
  if (kind === "places" && draft.preset === "doxel-progress") {
    const pair = doxelPair(draft, raw);
    if (!pair) return "";
    if (project.treeFromSchedule) return matchConfirmedDoxel(pair.floor, pair.room, project);
    return matchDoxelPlace(pair.floor, pair.room, project.locations);
  }
  if (kind === "places") return fillPlace(raw, project.locations).placeId;
  if (kind === "trades") return knownName(project, "trade", raw, project.trades) || (matchList(raw, project.trades) ?? "");
  return knownName(project, "company", raw, project.companies) || matchCompany(raw, project.companies);
}

export function scheduleReview(records: ImportRecord[]) {
  const dataDates = [...new Set(records.map((record) => record.dataDate || "").filter(Boolean))].sort();
  const finishes = [...new Set(records.map((record) => record.scheduledFinish || "").filter(Boolean))].sort();
  return {
    dataDate: dataDates.at(-1) ?? "",
    scheduledFinish: finishes.at(-1) ?? "",
    critical: records.filter((record) => onCriticalPath(record)).length,
  };
}

export function onCriticalPath(record: ImportRecord) {
  if (record.critical) return true;
  if (record.meaning === "closed" || record.statusRaw.trim().toLowerCase() === "complete") return false;
  return record.totalFloat !== null && record.totalFloat !== undefined && record.totalFloat <= 0;
}

export function latestReportDate(draft: ImportDraft) {
  const at = draft.columns.findIndex((column) => column.use === "report");
  if (at < 0) return "";
  let latest = "";
  for (const row of draft.rows) {
    const date = parseStoredDate(row[at] ?? "", draft.dateOrder);
    if (date && date > latest) latest = date;
  }
  return latest;
}

export function rollupName(raw: string) {
  const key = raw.trim().toLowerCase();
  return key === "" || key === "all";
}

function doxelRecord(
  row: string[],
  draft: ImportDraft,
  saved: Dataset | null,
  project: Project,
  index: Map<ColumnUse, number>,
): ImportRecord {
  const rawOf = (use: ColumnUse) => cell(row, index.get(use));
  const reportRaw = rawOf("report");
  const reportDate = reportRaw ? parseStoredDate(reportRaw, draft.dateOrder) : null;
  const tradeRaw = rawOf("trade");
  const category = rawOf("category");
  const floorRaw = doxelCell(row, index.get("floor"));
  const zoneRaw = doxelCell(row, index.get("zone"));
  const placeKey = rollupName(floorRaw) ? "" : doxelPlaceKey(floorRaw, zoneRaw);
  const placeId = placeKey ? resolveOne(draft, saved, "places", placeKey, project, []) || null : null;
  const floorKey = rollupName(floorRaw) ? "" : doxelPlaceKey(floorRaw, "");
  const floorId = floorKey ? resolveOne(draft, saved, "places", floorKey, project, []) || null : null;
  const zoneId = rollupName(zoneRaw) || rollupName(floorRaw) ? null : placeId;
  const trade = tradeRaw.toLowerCase() === "overall" ? "Overall" : tradeRaw ? resolveOne(draft, saved, "trades", tradeRaw, project, []) || null : null;
  const installed = numberOf(rawOf("installed"));
  const total = numberOf(rawOf("total"));
  const planned = numberOf(rawOf("planned"));
  const aheadBehind = numberOf(rawOf("ahead"));
  const rollup = rollupName(category) || rollupName(floorRaw) || rollupName(zoneRaw) || tradeRaw.toLowerCase() === "overall";
  const original: Record<string, string> = {};
  draft.headers.forEach((header, at) => {
    original[header] = row[at] ?? "";
  });
  const placeRaw = placeKey;
  return {
    key: [reportDate ?? reportRaw, tradeRaw, category, floorRaw, zoneRaw].join("|"),
    title: [tradeRaw, category, floorRaw, zoneRaw].filter(Boolean).join(" · "),
    statusRaw: "",
    meaning: "unknown",
    locationRaw: placeRaw,
    placeId,
    tradeRaw,
    trade,
    companyRaw: "",
    company: null,
    ball: "",
    due: null,
    dueRaw: "",
    created: reportDate,
    createdRaw: reportRaw,
    closed: null,
    closedRaw: "",
    conflicts: [],
    originals: [original],
    reportDate,
    category,
    floorRaw,
    zoneRaw,
    floorId,
    zoneId,
    installed,
    total,
    unit: rawOf("unit"),
    planned,
    aheadBehind,
    rollup,
  };
}

function numberOf(raw: string) {
  const text = raw.trim();
  if (!text) return null;
  const cleaned = text.replace(/,/g, "").replace(/%$/, "").replace(/\s+/g, "");
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function cell(row: string[] | undefined, index: number | undefined) {
  if (!row || index === undefined) return "";
  return (row[index] ?? "").replace(/\s+/g, " ").trim();
}

function doxelCell(row: string[] | undefined, index: number | undefined) {
  if (!row || index === undefined) return "";
  return (row[index] ?? "").trim();
}

function guessFor(header: string, preset: PresetId): ColumnPick | null {
  const directed = presetUse(header, preset);
  if (directed !== undefined) return directed;
  return guessUse(header);
}

function guessUse(header: string): ColumnPick | null {
  const trimmed = header.trim().toLowerCase();
  if (trimmed === "#" || trimmed === "item #" || trimmed === "rfi #" || trimmed === "no." || trimmed === "no") {
    return "number";
  }
  const key = trimmed.replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  if (["number", "item no", "item number", "rfi no", "rfi number"].includes(key)) return "number";
  if (["title", "subject"].includes(key)) return "title";
  if (key === "status") return "status";
  if (key === "location" || key === "area") return "location";
  if (key === "trade") return "trade";
  if (
    key === "company" ||
    key === "company name" ||
    key === "contractor" ||
    key === "responsible contractor" ||
    key === "responsible company" ||
    key === "assignee company" ||
    key === "assigned company"
  ) {
    return "company";
  }
  if (key === "ball in court" || key === "bic" || key === "assignee" || key === "assigned to") return "ball";
  if (key === "due" || key === "due date") return "due";
  if (key === "created" || key === "date created" || key === "created date") return "created";
  if (key === "closed" || key === "date closed" || key === "closed date") return "closed";
  return null;
}

function exactMeaning(raw: string): Meaning | null {
  const key = raw.trim().toLowerCase();
  if (key === "open") return "open";
  if (key === "closed") return "closed";
  if (key === "draft") return "draft";
  return null;
}

function matchList(raw: string, list: string[]) {
  const key = squash(raw);
  const hits = list.filter((item) => squash(item) === key);
  return hits.length === 1 ? hits[0] : null;
}

function squash(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function calendar(year: string, month: string, day: string) {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
