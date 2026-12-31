import { plainAnswer, type Answer, type AnswerSource, type ListRow, type RankRow } from "../answer-types";
import { longDate, meaningLabel } from "../import";
import type { AppliedFilters, NameFilter } from "../metrics";
import { sourceColor } from "../metrics/names";
import { splitParts } from "./check";
import { dateConflicts, sourceDates, type Computed } from "./tools";

const SCREEN_ROWS = 200;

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
  if (f.holderForCompany && f.companies.include) bits.push("using who holds each item where no company is listed");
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
  const files = sourceDates(c);
  const dates = [...new Set(files.map((f) => f.date))];
  const source = files[0]?.name ?? "";
  const asOf = dates.length === 1 ? longDate(dates[0]!) : "";
  return c.result.groups.map((g) => ({ ...base, label: g.label, count: g.count, asOf, source, finish: longDate(g.finish) || "—" }));
}

function titleOf(c: Computed) {
  const f = c.result.filters;
  const by = f.groupBy ? ` by ${f.groupBy === "ball" ? "next action" : f.groupBy === "detail" ? "category and floor" : f.groupBy}` : "";
  if (c.kind === "progress") return `Progress${by}`;
  if (c.kind === "schedule") return by ? `Finish${by}` : f.critical ? "Critical path" : f.atRisk ? "Activities at risk" : "Activities";
  const label = noun(f.sources, 2);
  return `${label[0]!.toUpperCase()}${label.slice(1)}${by}`;
}

/** Missing values worth stating: they could change what the figure means. */
export function materialGaps(c: Computed) {
  if (c.kind === "progress") return [];
  const r = c.result;
  return (r.missingValues ?? []).filter((m) => r.total === 0 || m.count >= r.total || m.count / m.outOf >= 0.1);
}

export function gapSentence(c: Computed, m: { field: string; count: number; outOf: number }) {
  const what = c.kind === "schedule" ? (m.outOf === 1 ? "activity" : "activities") : noun(c.result.filters.sources, m.outOf);
  return `${m.count} of ${m.outOf} otherwise matching ${what} ${m.count === 1 ? "has" : "have"} no ${m.field} recorded.`;
}

export const HOLDER_NOTE = "Where no company is listed, this uses whoever holds the item.";

export function conflictSentence(c: Computed) {
  if (c.kind !== "schedule") return "";
  const bad = dateConflicts(c.result);
  if (!bad.length) return "";
  return `The dates for ${bad.slice(0, 5).join(", ")} are inconsistent: the start is after the finish.`;
}

function caveats(c: Computed) {
  return [
    ...materialGaps(c).map((m) => gapSentence(c, m)),
    c.kind === "records" && c.result.holderUsed && !c.result.filters.companies.include ? HOLDER_NOTE : "",
    conflictSentence(c),
    ...alikeSentences(c),
  ].filter(Boolean);
}

/** Names that look like one company or trade. They stay counted apart until a person matches them. */
export function alikeSentences(c: Computed) {
  return (c.result.alikeNames ?? []).map((pair) => {
    const page = pair.kind === "company" ? "Companies" : "Trades";
    return `${pair.names[0]} and ${pair.names[1]} may be the same ${pair.kind}. Decide on Settings, then ${page}.`;
  });
}

/** A code-written sentence for one result, used where no model text is available. */
export function summarize(c: Computed): string {
  return [summary(c), ...caveats(c)].join(" ");
}

function summary(c: Computed): string {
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

/** `used` holds only the results the answer relies on, most important first. */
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
  const seen = new Set<string>();
  const listed: AnswerSource[] = [];
  for (const source of sources) {
    const id = `${source.projectId}:${source.datasetId}`;
    if (seen.has(id)) continue;
    seen.add(id);
    listed.push({
      name: source.name,
      asOf: source.date ? longDate(source.date) : "",
      color: sourceColor(source.preset),
    });
  }
  answer.sources = listed;
  const dates = [...new Set(sources.map((s) => s.date).filter(Boolean))];
  answer.asOf = dates.length > 1 ? "Each row uses its own export date" : longDate(dates[0] ?? "");

  let shownFrom: Computed | undefined;
  for (const c of used) {
    if (c.show === "chart" && c.kind === "records" && c.result.trend.length >= 3) {
      answer.visual = "line";
      answer.line = c.result.trend;
    } else if (c.show === "table") {
      const rank = rankOf(c);
      if (rank.length) {
        answer.rank = rank;
        answer.visual = "rank";
      } else if (!c.result.filters.groupBy) {
        answer.list = listOf(c);
        if (answer.list.length) answer.visual = "list";
      }
    }
    if (answer.visual !== "none") {
      answer.cardTitle = titleOf(c);
      shownFrom = c;
      break;
    }
  }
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
  const total = shownFrom
    ? shownFrom.result.total
    : used.reduce((max, c) => (c.kind !== "records" ? max : Math.max(max, c.result.total)), 0);
  answer.more = shown.length ? Math.max(0, total - shown.length) : 0;
  return answer;
}
