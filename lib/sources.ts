import { sourceState } from "./quality";
import type { Dataset, PresetId } from "./types";

export type SourceRow = {
  id: string;
  name: string;
  count: number;
  acceptedAt: string;
  exportDate: string;
  state: "current" | "old" | "review";
};

export type SourceGroup = {
  tool: string;
  rows: SourceRow[];
};

const TOOL_ORDER = ["Procore", "ACC", "Doxel", "Primavera P6"];

export function toolName(preset: PresetId) {
  if (preset === "procore-rfi" || preset === "procore-punch") return "Procore";
  if (preset === "acc-issues") return "ACC";
  if (preset === "doxel-progress") return "Doxel";
  if (preset === "p6-schedule") return "Primavera P6";
  if (preset === "cxalloy-issues") return "CxAlloy";
  return "Other";
}

/** Accepted sources and their status. Settings and Sources both read this list. */
export function listedSources(datasets: Dataset[], today: string): SourceRow[] {
  return datasets.flatMap((dataset) => {
    const current = dataset.versions.find((version) => version.current);
    if (!current) return [];
    return [
      {
        id: dataset.id,
        name: dataset.name,
        count: current.records.length > 0 ? current.records.length : (current.recordCount ?? 0),
        acceptedAt: current.acceptedAt,
        exportDate: current.exportDate,
        state: sourceState(dataset, today),
      },
    ];
  });
}

export function groupSources(datasets: Dataset[], rows: SourceRow[]): SourceGroup[] {
  const byId = new Map(datasets.map((dataset) => [dataset.id, dataset]));
  const groups = new Map<string, SourceRow[]>();
  for (const row of rows) {
    const tool = toolName(byId.get(row.id)?.preset || "");
    const list = groups.get(tool) ?? [];
    list.push(row);
    groups.set(tool, list);
  }
  return [...groups.entries()]
    .sort((a, b) => toolRank(a[0]) - toolRank(b[0]) || a[0].localeCompare(b[0]))
    .map(([tool, list]) => ({ tool, rows: sortSources(list, "top") }));
}

export function sortSources(rows: SourceRow[], recent: "top" | "bottom") {
  return [...rows].sort((a, b) => {
    const order = a.acceptedAt.localeCompare(b.acceptedAt) || a.name.localeCompare(b.name);
    return recent === "top" ? -order : order;
  });
}

export function uploadStamp(iso: string, timeZone: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { day: "", time: "" };
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" }).format(date);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(date);
  return { day, time };
}

function toolRank(tool: string) {
  const at = TOOL_ORDER.indexOf(tool);
  return at === -1 ? TOOL_ORDER.length : at;
}
