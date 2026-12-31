import type { ToolArgs } from "../answer-types";
import {
  OPERATIONS,
  PROGRESS_GROUPINGS,
  PROGRESS_SORTS,
  RECORD_GROUPINGS,
  RECORD_SORTS,
  RECORD_SOURCES,
  SCHEDULE_GROUPINGS,
  SCHEDULE_SORTS,
  calculate,
  describeProjects,
  namesBySource,
  type AbsentName,
  type AlikeNames,
  type MissingValue,
  queryProgress,
  queryRecords,
  querySchedule,
  recordsByKeys,
  type ActivityRow,
  type AppliedFilters,
  type KeyQuery,
  type MetricError,
  type ProgressQuery,
  type ProgressResult,
  type RecordQuery,
  type RecordResult,
  type RecordRow,
  type ScheduleQuery,
  type ScheduleResult,
  type SourceInfo,
} from "../metrics";
import type { Project } from "../types";
import type { Facts } from "./check";

type Schema = Record<string, unknown>;
export type ToolSchema = { type: "function"; name: string; description: string; parameters: Schema; strict: false };
export type ToolOutput = Record<string, unknown>;

export type Computed =
  | { kind: "records"; result: RecordResult; show: Show }
  | { kind: "progress"; result: ProgressResult; show: Show }
  | { kind: "schedule"; result: ScheduleResult; show: Show };

type Show = "text" | "table" | "chart";

const ROWS = 15;
const MAX_ROWS = 40;
const GROUPS = 50;
const NAMES = 300;
const CHOICES = 60;

const list = (description: string, items: Schema = { type: "string" }) => ({ type: "array", items, description });
const choice = (values: readonly string[], description: string) => ({ type: "string", enum: [...values], description });
const bool = (description: string) => ({ type: "boolean", description: `${description} Omit for no filter; false keeps only the opposite.` });
const limit = { type: "integer", minimum: 1, description: "Show at most this many rows or groups. Totals still cover the full set." };
const names = (what: string, values?: string[]) => {
  const items = values ? { type: "string", enum: values } : { type: "string" };
  return {
    type: "object",
    description: `${what}. include keeps these; exclude removes these. Omit for all.`,
    properties: { include: list("Values to keep", items), exclude: list("Values to leave out", items) },
    additionalProperties: false,
  };
};
const range = (what: string) => ({
  type: "object",
  description: `${what} within an inclusive date range (YYYY-MM-DD). Either side may be omitted.`,
  properties: { from: { type: "string" }, to: { type: "string" } },
  additionalProperties: false,
});
const status = names("Status. Omit to cover all statuses", ["open", "closed", "draft", "unknown"]);
const places = names("Project places. A place includes places under it. Sibling places mean either; places on one path (such as a hall and a floor inside it) mean that floor in that hall");
const projects = names("Project names");
const trades = names("Trade names");
const show = (values: Show[], description: string) => choice(values, `How the app displays this result under your answer. ${description}`);

function tool(name: string, description: string, properties: Record<string, Schema>, required: string[] = []): ToolSchema {
  return { type: "function", name, description, strict: false, parameters: { type: "object", properties, required, additionalProperties: false } };
}

export const TOOLS: ToolSchema[] = [
  tool("describe_projects", "Lists the projects, accepted sources with as-of dates, and the valid place, trade, company, and category names. Use search to find names when a list was cut short.", {
    search: { type: "string", description: "Only return names containing this text." },
    projects,
  }),
  tool("query_records", "Counts, lists, groups, or trends RFIs, punch items, and issues. Returns the total, how many of those are overdue, and the matching records. To rank across several sources, pass them all in one call with groupBy; never combine separate rankings.", {
    sources: list("Record sources to include.", { type: "string", enum: [...RECORD_SOURCES] }),
    status,
    places,
    trades,
    companies: names("Company names"),
    ball: names("Who holds the record next (assignee or ball in court)"),
    holderForCompany: { type: "boolean", description: "true uses the holder wherever the company is blank, for the companies filter and company grouping. Applied automatically when the chosen sources have no companies at all. When holderUsed is returned, say the holder was used." },
    projects,
    overdue: bool("true keeps only overdue records."),
    daysOpenGreaterThan: { type: "number", minimum: 0, description: "Only open records open strictly more than this many days." },
    due: range("Due date"),
    created: range("Creation date"),
    groupBy: choice(RECORD_GROUPINGS, "Group counts. place is the exact mapped place; building, hall, level, and zone roll up to that level of the location tree; ball is who holds the record next."),
    sort: choice(RECORD_SORTS, "count: largest groups first. oldest: earliest created. overdue: most overdue. daysOpen: longest open. due: soonest due."),
    limit,
    trend: { type: "boolean", description: "true adds the count at each accepted export date." },
    show: show(["text", "table", "chart"], "table shows the groups, or the records when ungrouped. chart draws the trend. text keeps records collapsed. Default: table for groups, chart for a trend of 3+ dates, otherwise text."),
  }, ["sources"]),
  tool("records_by_key", "Opens specific records by their record key. For schedule activities use query_schedule with keys.", {
    keys: list("Record keys exactly as written."),
    sources: list("Sources to search.", { type: "string", enum: [...RECORD_SOURCES] }),
    show: show(["text", "table"], "Default: table."),
  }, ["keys", "sources"]),
  tool("query_progress", "Installed progress, planned progress, and days ahead or behind from the latest progress capture. With no filters it returns the project overall. total is the number of matching rows.", {
    trades,
    places: names("Floors or zones named in the progress data"),
    categories: names("Progress categories"),
    projects,
    groupBy: choice(PROGRESS_GROUPINGS, "One row per group. place means floors. detail gives one row per trade, category, and floor as reported, useful when a trade has no per-floor total."),
    pace: choice(["behind", "ahead"], "Only rows behind or ahead of plan."),
    sort: choice(PROGRESS_SORTS, "behind: most behind first (default when grouped). ahead: most ahead first. close: closest to plan. percent: lowest percent first. percentHigh: highest percent first. label: alphabetical."),
    limit,
    show: show(["text", "table"], "table shows a ranking. Default: table when more than one row."),
  }),
  tool("query_schedule", "Start and finish dates, activity counts, and activities from the schedule. With no filters it covers the whole project. start and finish are the current dates for the full matching set; planned and baseline dates are separate.", {
    trades,
    places,
    projects,
    status: names("Activity status. open is unfinished, closed is complete. Omit to cover all", ["open", "closed", "draft", "unknown"]),
    critical: bool("true keeps only critical-path activities."),
    atRisk: bool("true keeps only at-risk activities."),
    keys: list("Specific activity IDs."),
    startsIn: range("Current start date"),
    finishesIn: range("Current finish date"),
    groupBy: choice(SCHEDULE_GROUPINGS, "Start, finish, and count per group. building, hall, level, and zone roll up to that level of the location tree."),
    sort: choice(SCHEDULE_SORTS, "finish: latest finish first (default for groups). finishSoonest: earliest finish first. start: earliest start first. count: most activities first. name: alphabetical."),
    limit,
    show: show(["text", "table"], "table shows the groups, or the activities when ungrouped. Default: table for groups or critical/at-risk lists, otherwise text."),
  }),
  tool("calculate", "Arithmetic on values already returned by other tools. Use it whenever you need a derived figure. sum adds values; difference is first minus second; percent is first as a percentage of second; daysBetween is the second date minus the first in calendar days. Never average progress percentages.", {
    operation: choice(OPERATIONS, "The operation."),
    values: list("Numbers taken from tool results.", { type: "number" }),
    dates: list("Two YYYY-MM-DD dates taken from tool results."),
  }, ["operation"]),
];

const ERROR_HELP: Record<string, string> = {
  "unknown-name": "That name is not on this project. If the user clearly meant one of the choices, call again with it; otherwise say it is not here.",
  "missing-source": "That source is not loaded here. choices lists the sources that are.",
  "unsupported-filter": "That argument or value is not supported. Correct the call using the choices, or say it can't be answered.",
  "missing-filter": "A required argument is missing.",
  "no-data": "There is no single reported figure for this scope. choices lists groupings and categories that have data; try one of those if it answers the question.",
  "needs-reimport": "This schedule was imported in an older format. Tell the user to import the schedule again.",
  "invalid-arguments": "The arguments were not a valid JSON object.",
  "unknown-tool": "No such tool.",
  "unverified-input": "calculate only accepts values returned by earlier tool calls or typed by the user.",
  "limit-reached": "The tool call limit for this turn is reached. Answer with what you have.",
  "tool-failed": "This calculation failed unexpectedly.",
};

export function toolError(code: string, filter = "", name = "", choices: string[] = []): ToolOutput {
  const ranked = rankChoices(choices, name);
  return compact({
    ok: false,
    error: code,
    message: ERROR_HELP[code] ?? "",
    argument: filter,
    value: name,
    choices: ranked.slice(0, CHOICES),
    choicesLeftOut: Math.max(0, ranked.length - CHOICES),
  });
}

function rankChoices(choices: string[], name: string) {
  const words = name.toLowerCase().split(/\W+/).filter((w) => w.length > 1);
  if (!words.length) return choices;
  const score = (c: string) => words.filter((w) => c.toLowerCase().includes(w)).length;
  return [...choices].sort((a, b) => score(b) - score(a));
}

function fromMetric(err: MetricError) {
  return { ...toolError(err.code, err.filter, err.name, err.choices), ...coverage(undefined, err.absentNames) };
}

function coverage(missing?: MissingValue[], absent?: AbsentName[], alike?: AlikeNames[]): ToolOutput {
  return compact({
    missingValues: missing?.map((m) => ({ without: m.field, count: m.count, outOf: m.outOf })),
    notInThisSource: absent?.map((a) => ({ argument: a.field, name: a.name, relatedNames: a.related })),
    alikeNames: alike?.map((a) => ({ kind: a.kind, names: a.names })),
  });
}

/** With no companies in any chosen source, a company question falls back to holders. */
function holderDefault(scope: Project[], args: ToolArgs) {
  if (args.holderForCompany !== undefined || !(args.companies || args.groupBy === "company") || !Array.isArray(args.sources)) return false;
  const bySource = namesBySource(scope);
  const chosen = args.sources.map((s) => bySource[String(s)]).filter(Boolean);
  return chosen.length > 0 && chosen.every((s) => s!.companies.length === 0) && chosen.some((s) => s!.ball.length > 0);
}

/** Drops empty values so results stay short. Zero counts that matter are kept by the caller. */
function compact(obj: Record<string, unknown>, keep: string[] = []): ToolOutput {
  const out: ToolOutput = {};
  for (const [key, value] of Object.entries(obj)) {
    if (keep.includes(key)) {
      out[key] = value;
      continue;
    }
    if (value === null || value === undefined || value === "" || value === 0) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    out[key] = value;
  }
  return out;
}

function appliedFilters(filters: AppliedFilters): ToolOutput {
  const out: ToolOutput = {};
  for (const [key, value] of Object.entries(filters)) {
    if (key === "limit" || key === "sort" || value === null || value === undefined || value === "") continue;
    if (typeof value === "object" && !Array.isArray(value)) {
      const sides = compact(value as Record<string, unknown>);
      if (Object.keys(sides).length) out[key] = sides;
      continue;
    }
    out[key] = value;
  }
  return out;
}

function files(sources: SourceInfo[], multi: boolean, own: Record<string, string> = {}) {
  return sources.map((s) => compact({ file: s.name, asOf: own[s.datasetId] || s.asOf, project: multi ? s.projectName : "" }));
}

function capNames(values: string[], search: string) {
  const hits = search ? values.filter((v) => v.toLowerCase().includes(search)) : values;
  return { shown: hits.slice(0, NAMES), leftOut: Math.max(0, hits.length - NAMES) };
}

export function describe(projects: Project[], search = ""): ToolOutput {
  const d = describeProjects(projects);
  const multi = projects.length > 1;
  const mapped = new Set(d.places);
  const out: ToolOutput = {
    ok: true,
    projects: d.projects.map((p) => p.name),
    sources: d.sources.map((s) => compact({ source: s.preset, file: s.name, asOf: s.asOf, project: multi ? s.projectName : "", supports: s.calculations })),
  };
  const needle = search.toLowerCase().trim();
  out.namesBySource = Object.fromEntries(Object.entries(namesBySource(projects)).map(([source, held]) => [source, compact({
    trades: capNames(held.trades, needle).shown,
    companies: capNames(held.companies, needle).shown,
    ball: capNames(held.ball, needle).shown,
  })]));
  if (d.placeLevels.length) out.placeLevels = d.placeLevels;
  const groups: [string, string[]][] = [
    ["places", d.places],
    ["trades", d.trades],
    ["companies", d.companies],
    ["ball", d.ball],
    ["categories", d.categories],
    ["progressOnlyPlaces", d.progressPlaces.filter((p) => !mapped.has(p))],
  ];
  for (const [key, values] of groups) {
    const { shown, leftOut } = capNames(values, search.toLowerCase().trim());
    out[key] = shown;
    if (leftOut) out[`${key}LeftOut`] = leftOut;
  }
  return out;
}

/** Removes empty placeholders a model sometimes sends for arguments it does not mean to use. */
export function cleanArgs(value: unknown): ToolArgs | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const out: ToolArgs = {};
  for (const [key, raw] of Object.entries(value)) {
    if (raw === null || raw === undefined || raw === "") continue;
    if (typeof raw === "object" && !Array.isArray(raw)) {
      const inner = Object.fromEntries(
        Object.entries(raw).filter(([, v]) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)),
      );
      if (Object.keys(inner).length === 0) continue;
      out[key] = inner;
      continue;
    }
    out[key] = raw;
  }
  return out;
}

function recordOut(row: RecordRow, multi: boolean, mixed: boolean) {
  return compact({
    key: row.key,
    title: row.title,
    status: row.statusRaw || row.meaning,
    place: row.place,
    trade: row.trade,
    company: row.company,
    ball: row.ball,
    due: row.due,
    created: row.created,
    overdueDays: row.overdueDays,
    daysOpen: row.daysOpen,
    source: mixed ? row.preset : "",
    project: multi ? row.projectName : "",
  });
}

function activityOut(row: ActivityRow, multi: boolean) {
  return compact({
    key: row.key,
    title: row.title,
    trade: row.trade,
    place: row.place || row.locationRaw,
    status: row.statusRaw || row.meaning,
    start: row.start,
    finish: row.finish,
    plannedStart: row.plannedStart,
    plannedFinish: row.plannedFinish,
    baselineFinish: row.baselineFinish,
    critical: row.critical || null,
    atRisk: row.atRisk || null,
    project: multi ? row.projectName : "",
  });
}

function rowCap(args: ToolArgs) {
  return typeof args.limit === "number" ? Math.min(args.limit, MAX_ROWS) : ROWS;
}

export function dateConflicts(r: ScheduleResult) {
  const bad = (s: { start: string; finish: string }) => Boolean(s.start && s.finish && s.start > s.finish);
  if (r.filters.groupBy) return r.groups.filter(bad).map((g) => g.label);
  return bad(r) ? ["this set of activities"] : [];
}

export type ToolRun = { output: ToolOutput; computed?: Computed; args?: ToolArgs };

/** Each source a result used, with the date that source describes. */
export function sourceDates(c: Computed) {
  const own = c.kind === "records" ? {} : c.result.sourceDates;
  return c.result.sources.map((s) => ({ ...s, date: own[s.datasetId] || s.asOf }));
}

export function runTool(scope: Project[], name: string, input: unknown, facts?: Facts): ToolRun {
  const schema = TOOLS.find((t) => t.name === name);
  if (!schema) return { output: toolError("unknown-tool", "", name, TOOLS.map((t) => t.name)) };
  const cleaned = cleanArgs(input);
  if (!cleaned) return { output: toolError("invalid-arguments") };
  const { show: asked, ...args } = cleaned;
  const props = schema.parameters.properties as Record<string, { enum?: string[] }>;
  if (asked !== undefined && !props.show?.enum?.includes(asked as string)) {
    return { output: toolError("unsupported-filter", "show", String(asked), props.show?.enum ?? []) };
  }
  const pick = (fallback: Show) => (asked as Show | undefined) ?? fallback;
  const multi = scope.length > 1;

  try {
    if (name === "describe_projects") {
      const extra = Object.keys(args).find((k) => !Object.keys(props).includes(k));
      if (extra) return { output: toolError("unsupported-filter", extra, extra, Object.keys(props)) };
      let chosen = scope;
      if (args.projects) {
        const f = (Array.isArray(args.projects) ? { include: args.projects } : args.projects) as { include?: unknown; exclude?: unknown };
        const all = scope.map((p) => p.name);
        const sides = [f.include ?? [], f.exclude ?? []];
        if (!sides.every(Array.isArray)) return { output: toolError("unsupported-filter", "projects", "", all) };
        const [inc, exc] = (sides as unknown[][]).map((side) => side.map((v) => String(v).trim().toLowerCase()));
        const bad = [...inc!, ...exc!].find((v) => !all.some((n) => n.toLowerCase() === v));
        if (bad) return { output: toolError("unknown-name", "projects", bad, all) };
        chosen = scope.filter((p) => (!inc!.length || inc!.includes(p.name.toLowerCase())) && !exc!.includes(p.name.toLowerCase()));
      }
      return { output: describe(chosen, typeof args.search === "string" ? args.search : "") };
    }

    if (name === "query_records" || name === "records_by_key") {
      const byKey = name === "records_by_key";
      if (byKey && Array.isArray(args.sources)) {
        const other = args.sources.find((s) => !(RECORD_SOURCES as readonly unknown[]).includes(s));
        if (other) return { output: toolError("unsupported-filter", "sources", String(other), [...RECORD_SOURCES]) };
      }
      const fellBack = !byKey && holderDefault(scope, args);
      if (fellBack) args.holderForCompany = true;
      const r = byKey ? recordsByKeys(scope, args as KeyQuery) : queryRecords(scope, args as RecordQuery);
      if (!r.ok) return { output: fromMetric(r) };
      const grouped = Boolean(r.filters.groupBy);
      const groups = r.groups.slice(0, GROUPS);
      const hiddenGroups = r.groups.slice(GROUPS);
      const rows = grouped || args.trend === true ? [] : r.rows.slice(0, rowCap(args));
      const filters = appliedFilters(r.filters);
      if (!byKey && !filters.status) filters.status = "all statuses";
      const output = compact({
        ok: true,
        filters,
        files: files(r.sources, multi),
        total: r.total,
        overdue: r.overdue,
        groups: groups.map((g) => ({ label: g.label, count: g.count, overdue: g.overdue, allRecordsInGroup: g.total })),
        groupCount: grouped ? r.groups.length + r.groupsLeftOut : 0,
        ungrouped: r.ungrouped,
        groupsLeftOut: r.groupsLeftOut + hiddenGroups.length,
        rowsInGroupsLeftOut: r.rowsInGroupsLeftOut + hiddenGroups.reduce((s, g) => s + g.count, 0),
        trend: r.trend,
        trendNote: args.trend === true && r.trend.length < 3 ? "Fewer than three export dates, so this is not a trend." : "",
        rows: rows.map((row) => recordOut(row, multi, r.filters.sources.length > 1)),
        rowsLeftOut: grouped || args.trend === true ? 0 : r.total - rows.length,
        missingDueDate: r.missingDue,
        missingCreatedDate: r.missingCreated,
        missingKeys: r.missingKeys,
        ...coverage(r.missingValues, r.absentNames, r.alikeNames),
        ranking: r.ranking,
        holderUsed: r.holderUsed,
        holderNote: r.holderUsed
          ? "holderUsed records have no company, so whoever holds them was used. Say that in the answer."
          : r.holderAvailable ? `${r.holderAvailable} records have no company but do have a holder. Call again with holderForCompany true to use it.` : "",
      }, ["total", "overdue"]);
      const fallback: Show = r.trend.length >= 3 ? "chart" : byKey || groups.length > 1 ? "table" : "text";
      return { output, computed: { kind: "records", result: r, show: pick(fallback) }, ...(fellBack ? { args: { ...cleaned, holderForCompany: true } } : {}) };
    }

    if (name === "query_progress") {
      const r = queryProgress(scope, args as ProgressQuery);
      if (!r.ok) {
        const out = fromMetric(r);
        if (r.code === "no-data") {
          const isGrouping = (c: string) => (PROGRESS_GROUPINGS as readonly string[]).includes(c);
          const groupings = r.choices.filter((c) => isGrouping(c) && c !== "project" && c !== "place" && c !== args.groupBy && !(c === "trade" && args.trades));
          const categories = r.choices.filter((c) => !isGrouping(c));
          const works = (change: ToolArgs) => queryProgress(scope, { ...args, ...change } as ProgressQuery).ok;
          const alternatives: ToolArgs[] = [];
          if (!args.categories) {
            const usable = categories.slice(0, 20).filter((c) => works({ categories: { include: [c] } }));
            for (const c of usable.slice(0, 5)) alternatives.push({ categories: { include: [c] } });
          }
          for (const g of groupings) alternatives[g === "detail" && args.groupBy ? "unshift" : "push"]({ groupBy: g });
          delete out.choices;
          out.tryWith = alternatives;
          out.message = alternatives.length
            ? "There is no single reported figure at this grain. tryWith lists changes to this call that do return data. Use one only if it answers the question, and say which category or grouping you used."
            : "There is no reported progress figure for this scope.";
        }
        return { output: out };
      }
      const rows = r.rows.slice(0, GROUPS);
      const output = compact({
        ok: true,
        filters: appliedFilters(r.filters),
        files: files(r.sources, multi, r.sourceDates),
        total: r.total,
        rows: rows.map((row) => compact({
          label: row.label,
          trade: row.trade,
          category: row.category === "All" ? "" : row.category,
          place: row.place === "All" ? "" : row.place,
          installedPct: row.installedPct,
          plannedPct: row.plannedPct,
          daysAheadBehind: row.days,
          installed: row.installed,
          quantityTotal: row.total,
          unit: row.unit,
          reportDate: row.reportDate,
          project: multi ? row.projectName : "",
        }, ["installedPct", "plannedPct", "daysAheadBehind", "installed", "quantityTotal"])),
        rowsLeftOut: r.total - rows.length,
        noDataFor: r.missing,
        ...coverage(undefined, r.absentNames, r.alikeNames),
        ranking: r.ranking,
      }, ["total"]);
      return { output, computed: { kind: "progress", result: r, show: pick(r.rows.length > 1 ? "table" : "text") } };
    }

    if (name === "query_schedule") {
      const r = querySchedule(scope, { sort: "finish", ...args } as ScheduleQuery);
      if (!r.ok) return { output: fromMetric(r) };
      const grouped = Boolean(r.filters.groupBy);
      const groups = r.groups.slice(0, GROUPS);
      const hiddenGroups = r.groups.slice(GROUPS);
      const rows = grouped ? [] : r.rows.slice(0, rowCap(args));
      const output = compact({
        ok: true,
        filters: appliedFilters(r.filters),
        files: files(r.sources, multi, r.sourceDates),
        total: r.total,
        start: r.start,
        finish: r.finish,
        plannedStart: r.plannedStart,
        plannedFinish: r.plannedFinish,
        baselineFinish: r.baselineFinish,
        baseline: r.total > 0 && !r.baselineChecked ? "No baseline dates in this schedule." : "",
        groups: groups.map((g) => compact({ ...g }, ["count"])),
        groupCount: grouped ? r.groups.length + r.groupsLeftOut : 0,
        ungrouped: r.ungrouped,
        groupsLeftOut: r.groupsLeftOut + hiddenGroups.length,
        rowsInGroupsLeftOut: r.rowsInGroupsLeftOut + hiddenGroups.reduce((s, g) => s + g.count, 0),
        rows: rows.map((row) => activityOut(row, multi)),
        rowsLeftOut: grouped ? 0 : r.total - rows.length,
        ...coverage(r.missingValues, r.absentNames, r.alikeNames),
        ranking: r.ranking,
        inconsistentDates: dateConflicts(r),
        baselineNote: r.filters.atRisk !== null && !r.baselineChecked ? r.baselineNote : "",
      }, ["total"]);
      const flagged = r.filters.critical === true || r.filters.atRisk === true || Boolean(r.filters.keys);
      const fallback: Show = (grouped ? groups.length > 1 : flagged && r.total > 0) ? "table" : "text";
      return { output, computed: { kind: "schedule", result: r, show: pick(fallback) } };
    }

    const r = calculate(args as Parameters<typeof calculate>[0]);
    if (!r.ok) return { output: fromMetric(r) };
    if (facts) {
      const badValue = (args.values as number[] | undefined)?.find((v) => !facts.numbers.has(Math.abs(v)));
      if (badValue !== undefined) return { output: toolError("unverified-input", "values", String(badValue)) };
      const badDate = (args.dates as string[] | undefined)?.find((d) => !facts.dates.has(d));
      if (badDate !== undefined) return { output: toolError("unverified-input", "dates", badDate) };
    }
    return { output: { ok: true, ...args, result: r.value } };
  } catch (err) {
    console.error(`[chat] tool ${name} failed: ${err instanceof Error ? err.message : String(err)}`);
    return { output: toolError("tool-failed") };
  }
}
