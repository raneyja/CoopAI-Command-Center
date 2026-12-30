import type { ColumnPick, Meaning, PresetId } from "./types";
import { PRESET_IDS } from "./types";

export type Preset = {
  id: PresetId;
  label: string;
  blurb: string;
  steps: string[];
};

export const PRESETS: Preset[] = [
  {
    id: "procore-rfi",
    label: "Procore RFIs",
    blurb: "One RFI per row. Open only when the file says Open.",
    steps: [
      "Open RFIs in the Procore project.",
      "Export a CSV with every column.",
      "Upload it here. The next file with the same name uses this match.",
    ],
  },
  {
    id: "procore-punch",
    label: "Procore punch",
    blurb: "One punch item per row. Open unless the file says Closed.",
    steps: [
      "Open the punch list in the Procore project.",
      "Export a CSV with every column.",
      "Upload it here. The next file with the same name uses this match.",
    ],
  },
  {
    id: "acc-issues",
    label: "ACC issues",
    blurb: "One issue per row. Issue type is not a trade until you match it.",
    steps: [
      "Export the issue report as Excel.",
      "Include every column. A capped report is labeled before it is accepted.",
      "Upload it here. The next file with the same name uses this match.",
    ],
  },
  {
    id: "cxalloy-issues",
    label: "CxAlloy issues",
    blurb: "One issue per row. Discipline is not a trade until you match it.",
    steps: [
      "Export issues as CSV. Tests and attempts are a separate file.",
      "Include every column.",
      "Upload it here. The next file with the same name uses this match.",
    ],
  },
  {
    id: "doxel-progress",
    label: "Doxel progress",
    blurb: "One capture, one trade, one category, one floor, and one zone.",
    steps: [
      "Export the progress history CSV from Doxel.",
      "Include every column. Rollup rows stay apart from detail rows.",
      "Upload it here. The next file with the same name uses this match.",
    ],
  },
  {
    id: "p6-schedule",
    label: "Primavera P6",
    blurb: "One activity per row. The finish date and the critical path come from this file.",
    steps: [
      "Export the schedule from Primavera P6 as XER. XML works when the same activity columns are present.",
      "The data date in the export is the export date.",
      "Upload it here. The next export with the same name uses this match.",
    ],
  },
];

export const IMPORT_PRESETS = PRESETS.filter((preset) => preset.id !== "cxalloy-issues");

export function presetById(value: string): Preset | null {
  return PRESETS.find((preset) => preset.id === value) ?? null;
}

export function asPreset(value: string): PresetId {
  return (PRESET_IDS as readonly string[]).includes(value) ? (value as PresetId) : "";
}

export function headerKey(header: string) {
  return header.trim().toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

const LOCKED: Record<"procore-rfi" | "procore-punch" | "acc-issues" | "doxel-progress" | "p6-schedule", { use: Record<string, ColumnPick>; ignore: Set<string> }> = {
  "procore-rfi": {
    use: {
      number: "number",
      subject: "title",
      status: "status",
      "initiated at": "created",
      "due date": "due",
      "responsible contractor id": "company",
      "ball in court": "ball",
      "location id": "location",
      "closed date": "closed",
    },
    ignore: new Set([
      "revision",
      "received from id",
      "rfi manager",
      "assigned id",
      "schedule impact",
      "cost impact",
      "cost code",
      "sub job",
      "rfi stage",
      "distribution list",
      "private",
    ]),
  },
  "procore-punch": {
    use: {
      title: "title",
      status: "status",
      "date created": "created",
      "due date": "due",
      location: "location",
      trade: "trade",
      "assignee company": "company",
      "ball in court": "ball",
      "date closed": "closed",
    },
    ignore: new Set([
      "type",
      "description",
      "assignee name",
      "assignee response",
      "closed by",
      "date notified",
      "date resolved",
      "punch item manager",
      "final approver",
      "creator",
      "reference",
      "priority",
      "cost code",
      "cost impact",
      "cost impact amount",
      "schedule impact",
      "schedule impact days",
    ]),
  },
  "acc-issues": {
    use: {
      id: "number",
      title: "title",
      status: "status",
      "created on": "created",
      "due date": "due",
      "assigned to": "ball",
      company: "company",
      location: "location",
    },
    ignore: new Set([
      "category",
      "type",
      "description",
      "watchers",
      "created by",
      "start date",
      "location details",
      "placement",
      "root cause",
      "published",
      "updated by",
      "updated on",
      "closed by",
      "comments",
    ]),
  },
  "doxel-progress": {
    use: {
      "report date": "report",
      trade: "trade",
      "progress category name": "category",
      "floor name": "floor",
      "zone name": "zone",
      "quantity installed": "installed",
      "quantity total": "total",
      unit: "unit",
      "percent complete": "percent",
      "planned percent complete": "planned",
      "ahead behind days": "ahead",
    },
    ignore: new Set([
      "trade display tag",
      "start time",
      "end time",
      "planned duration",
      "actual duration",
      "slip in days",
      "critical path",
    ]),
  },
  "p6-schedule": {
    use: {
      "activity id": "number",
      "activity name": "title",
      status: "status",
      wbs: "location",
      discipline: "trade",
      contractor: "company",
      start: "start",
      finish: "finish",
      "planned start": "plannedStart",
      "planned finish": "plannedFinish",
      "actual finish": "actualFinish",
      "baseline finish": "baselineFinish",
      "percent complete": "percent",
      "total float": "float",
      critical: "critical",
      "data date": "dataDate",
      "scheduled finish": "scheduledFinish",
    },
    ignore: new Set(),
  },
};

export function presetUse(header: string, preset: PresetId): ColumnPick | null | undefined {
  if (preset === "procore-rfi" || preset === "procore-punch" || preset === "acc-issues" || preset === "doxel-progress" || preset === "p6-schedule") {
    if (preset === "procore-punch" && header.trim() === "#") return "number";
    const locked = LOCKED[preset];
    const key = headerKey(header);
    if (locked.use[key]) return locked.use[key];
    if (locked.ignore.has(key)) return "skip";
    return null;
  }
  const key = headerKey(header);
  if (["discipline", "issue type", "subtype", "asset", "cost code", "priority", "punch item manager", "type"].includes(key)) {
    return null;
  }
  if (preset === "cxalloy-issues" && (key === "issue id" || key === "issue number")) return "number";
  return undefined;
}

export function presetMeaning(preset: PresetId, raw: string): Meaning | "" {
  const key = raw.trim().toLowerCase();
  if (!key) return "";
  if (preset === "procore-punch") {
    if (key === "closed") return "closed";
    return "open";
  }
  if (preset === "acc-issues") {
    if (key === "open" || key === "in review") return "open";
    if (key === "closed") return "closed";
    if (key === "draft") return "draft";
    return "";
  }
  if (preset === "procore-rfi" || preset === "cxalloy-issues") {
    if (key === "open") return "open";
    if (key === "closed") return "closed";
    if (key === "draft") return "draft";
    return "";
  }
  if (preset === "p6-schedule") {
    if (key === "complete") return "closed";
    if (key === "in progress" || key === "not started") return "open";
    return "";
  }
  return "";
}

export function distinctTrades(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

export function scopeLabel(scope: string, oneTrade: boolean) {
  const parts: string[] = [];
  if (scope === "capped") parts.push("Capped or filtered");
  if (oneTrade || scope === "one-trade") parts.push("One trade");
  return parts.join(" · ");
}

export function scopeGate(preset: PresetId, trades: string[], scope: string, oneTrade: boolean): { ok: true } | { ok: false; code: "need-label" } {
  const single = trades.length === 1;
  if (preset === "acc-issues" && scope !== "full" && scope !== "capped") return { ok: false, code: "need-label" };
  if (preset && single && !oneTrade) return { ok: false, code: "need-label" };
  return { ok: true };
}
