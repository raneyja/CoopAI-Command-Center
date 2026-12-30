import { plainAnswer, type Answer, type ListRow, type RankRow } from "../answer-types";
import { longDate, meaningLabel } from "../import";
import type { AppliedFilters, NameFilter } from "../metrics";
import { splitParts } from "./check";
import type { Computed } from "./tools";

const SCREEN_ROWS = 200;
const MIXED = "Each row uses its own export date";

const NOUNS: Record<string, [string, string]> = {
  "procore-rfi": ["RFI", "RFIs"],
  "procore-punch": ["punch item", "punch items"],
  "acc-issues": ["ACC issue", "ACC issues"],
  "cxalloy-issues": ["CxAlloy issue", "CxAlloy issues"],
};

function noun(sources: string[], n: number) {
  const pair = (sources.length === 1 && NOUNS[sources[0]!]) || ["record", "records"];
  return n === 1 ? pair[0] : pair[1];
}

function names(filter: NameFilter) {
  return [...(filter.include ?? []), ...(filter.exclude ?? []).map((n) => `excluding ${n}`)].join(", ");
}

function scopeOf(f: AppliedFilters) {
  const bits = [f.status, f.trades, f.categories, f.places, f.companies, f.ball ?? {}, f.projects].map(names).filter(Boolean);
  if (f.overdue !== null) bits.push(f.overdue ? "overdue" : "not overdue");
  if (f.daysOpenGreaterThan !== null) bits.push(`open more than ${f.daysOpenGreaterThan} days`);
  if (f.critical !== null) bits.push(f.critical ? "critical path" : "not critical");
  if (f.atRisk !== null) bits.push(f.atRisk ? "at risk" : "not at risk");
  if (f.pace) bits.push(f.pace);
  for (const [key, r] of Object.entries(f.ranges ?? {})) {
    const label = { due: "due", created: "created", startsIn: "starting", finishesIn: "finishing" }[key] ?? key;
    bits.push(`${label} ${[r.from && `from ${longDate(r.from)}`, r.to && `through ${longDate(r.to)}`].filter(Boolean).join(" ")}`);
  }
  return bits.join(" · ");
}

function listOf(c: Computed): ListRow[] {
  if (c.kind === "records") {
    return c.result.rows.slice(0, SCREEN_ROWS).map((row) => ({
      projectId: row.projectId,
      datasetId: row.datasetId,
      key: row.key,
      title: row.title,
      place: row.place || row.locationRaw,
      due: row.due ? longDate(row.due) : "",
      overdue: row.overdueDays === null ? "" : `${row.overdueDays} ${row.overdueDays === 1 ? "day" : "days"} overdue`,
      ball: row.ball,
      status: row.statusRaw || meaningLabel(row.meaning),
      source: row.source,
      color: row.color,
    }));
  }
  if (c.kind === "schedule") {
    return c.result.rows.slice(0, SCREEN_ROWS).map((row) => ({
      projectId: row.projectId,
      datasetId: row.datasetId,
      key: row.key,
      title: row.title,
      place: row.place || row.locationRaw,
      due: row.finish ? longDate(row.finish) : "",
      overdue: "",
      ball: row.companyRaw,
      status: row.statusRaw || meaningLabel(row.meaning),
      source: row.source,
      color: "#9A9A96",
    }));
  }
  return [];
}

function rankOf(c: Computed): RankRow[] {
  if (c.kind === "records") return c.result.groups.map((g) => ({ ...g, asOf: longDate(g.asOf) }));
  const base = { total: 0, overdue: 0, color: "#9A9A96" };
  if (c.kind === "progress") {
    return c.result.rows.map((row) => ({ ...base, label: row.label, count: row.days ?? 0, asOf: longDate(row.reportDate), source: row.source, days: row.days, percent: row.installedPct }));
  }
  const source = c.result.sources[0]?.name ?? "";
  return c.result.groups.map((g) => ({ ...base, label: g.label, count: g.count, asOf: longDate(c.result.asOf), source, finish: longDate(g.finish) || "—" }));
}

function titleOf(c: Computed) {
  const f = c.result.filters;
  const by = f.groupBy ? ` by ${f.groupBy === "ball" ? "next action" : f.groupBy === "detail" ? "category and floor" : f.groupBy}` : "";
  if (c.kind === "progress") return `Progress${by}`;
  if (c.kind === "schedule") return by ? `Finish${by}` : f.critical ? "Critical path" : f.atRisk ? "Activities at risk" : "Activities";
  const label = noun(f.sources, 2);
  return `${label[0]!.toUpperCase()}${label.slice(1)}${by}`;
}

function sourceDates(c: Computed) {
  const r = c.result;
  const shared = /^\d{4}-/.test(r.asOf) ? r.asOf : "";
  return r.sources.map((s) => ({ name: s.name, date: shared || s.asOf }));
}

/** A code-written sentence for one result, used where no model text is available. */
export function summarize(c: Computed): string {
  const scope = scopeOf(c.result.filters);
  const tail = scope ? ` (${scope})` : "";
  if (c.kind === "records") return `${c.result.total} ${noun(c.result.filters.sources, c.result.total)}${tail || " across all statuses"}.`;
  if (c.kind === "schedule") {
    const r = c.result;
    if (r.total === 0) return `0 activities${tail}.`;
    return `${r.finish ? `Finish ${longDate(r.finish)}, ` : ""}${r.total} ${r.total === 1 ? "activity" : "activities"}${tail}.`;
  }
  const r = c.result;
  const row = r.rows[0];
  const unit = r.filters.groupBy && r.filters.groupBy !== "detail" ? r.filters.groupBy : "item";
  const plural = unit.endsWith("y") ? `${unit.slice(0, -1)}ies` : `${unit}s`;
  if (!row) return `0 ${plural}${tail}.`;
  if (r.rows.length > 1 && !r.filters.limit) return `${r.total} ${plural}${tail}.`;
  const bits = [
    row.installedPct !== null ? `${row.installedPct}% installed` : "",
    row.plannedPct !== null ? `${row.plannedPct}% planned` : "",
    row.days === null ? "" : row.days === 0 ? "on plan" : `${Math.abs(row.days)} days ${row.days < 0 ? "behind" : "ahead"}`,
  ].filter(Boolean);
  return `${row.label}: ${bits.join(", ")}${r.rows.length > 1 ? tail : ""}.`;
}

function tidy(text: string) {
  return text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#{1,6}\s+/gm, "").trim();
}

export function present(question: string, text: string, used: Computed[], gaps: string[] = []): Answer {
  const answer = plainAnswer(question);
  const clean = tidy(text);
  const newline = clean.indexOf("\n");
  if (newline >= 0) {
    answer.lead = clean.slice(0, newline).trim();
    answer.rest = clean.slice(newline).trim();
  } else {
    const [first = "", ...others] = splitParts(clean);
    answer.lead = first;
    answer.rest = others.join(" ");
  }
  answer.gaps = gaps;

  const sources = used.flatMap(sourceDates);
  const files = [...new Set(sources.map((s) => s.name))];
  const dates = [...new Set(sources.map((s) => s.date).filter(Boolean))];
  answer.asOf = dates.length > 1 ? MIXED : longDate(dates[0] ?? "");
  answer.sourceLine = files.length ? [files.join(" · "), answer.asOf].filter(Boolean).join(" · ") : "";

  for (const c of [...used].reverse()) {
    if (c.show === "chart" && c.kind === "records" && c.result.trend.length >= 3 && answer.visual === "none") {
      answer.visual = "line";
      answer.line = c.result.trend;
      answer.cardTitle = titleOf(c);
    }
  }
  if (answer.visual === "none") {
    for (const c of [...used].reverse()) {
      if (c.show !== "table") continue;
      const rank = rankOf(c);
      if (rank.length) {
        if (!answer.rank.length) {
          answer.rank = rank;
          answer.cardTitle = titleOf(c);
          answer.visual = "rank";
        }
        continue;
      }
      if (c.result.filters.groupBy || answer.list.length) continue;
      answer.list = listOf(c);
      if (answer.list.length && answer.visual === "none") {
        answer.visual = "list";
        answer.cardTitle = titleOf(c);
      }
    }
  }
  if (answer.visual === "list") answer.sourceLine = "";
  if (answer.visual === "none") {
    const seen = new Set<string>();
    answer.evidence = used
      .filter((c) => c.kind === "records")
      .flatMap(listOf)
      .filter((row) => {
        const id = `${row.datasetId}:${row.key}`;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .slice(0, SCREEN_ROWS);
  }
  const shown = answer.list.length ? answer.list : answer.evidence;
  const total = used.reduce((max, c) => (c.kind === "progress" || c.result.filters.groupBy ? max : Math.max(max, c.result.total)), 0);
  answer.more = shown.length ? Math.max(0, total - shown.length) : 0;
  return answer;
}
