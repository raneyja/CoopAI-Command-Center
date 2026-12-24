import { longDate, meaningLabel, placeOptions } from "./import";
import type { Dataset, ImportRecord, Meaning, PresetId, Project } from "./types";

const BANNED = ["catalog", "lookup", "partial", "register", "field", "publication", "not established"];

export type PlanAsk = "list" | "count" | "group" | "trend" | "missing";

export type Plan = {
  text: string;
  ask: PlanAsk;
  meaning: Meaning | "any";
  overdue: boolean;
  olderThanDays: number | null;
  limit: number | null;
  sort: "count" | "oldest" | "overdue";
  source: PresetId | "issues" | "";
  place: string;
  trade: string;
  company: string;
  project: string;
  groupBy: "place" | "trade" | "company" | "project" | "source" | "";
  missing: string;
};

export type ListRow = {
  projectId: string;
  datasetId: string;
  key: string;
  title: string;
  place: string;
  due: string;
  overdue: string;
  ball: string;
  status: string;
  source: string;
  color: string;
};

export type RankRow = {
  label: string;
  count: number;
  total: number;
  overdue: number;
  asOf: string;
  source: string;
  color: string;
};

export type Answer = {
  question: string;
  lead: string;
  rest: string;
  scopes: string[];
  asOf: string;
  sourceLine: string;
  visual: "none" | "list" | "rank" | "line";
  cardTitle: string;
  list: ListRow[];
  evidence: ListRow[];
  more: number;
  rank: RankRow[];
  line: { date: string; count: number }[];
  callout: string;
  gaps: string[];
  followups: string[];
};

type Fact = {
  projectId: string;
  projectName: string;
  datasetId: string;
  preset: PresetId;
  source: string;
  color: string;
  asOf: string;
  key: string;
  title: string;
  meaning: Meaning;
  place: string;
  locationRaw: string;
  trade: string;
  company: string;
  ball: string;
  due: string;
  created: string;
  statusRaw: string;
  overdueDays: number | null;
  daysOpen: number | null;
};

type PartResult = {
  plan: Plan;
  facts: Fact[];
  files: { name: string; asOf: string }[];
  aside: string;
  points: { date: string; count: number }[];
  rank: RankRow[];
};

export function asksProgress(question: string) {
  return /\b(progress|how far along|percent complete|ahead or behind|behind schedule)\b/i.test(question);
}

export function sentenceOk(text: string, allowed: number[]) {
  const lower = text.toLowerCase();
  if (lower.includes("no data available")) return false;
  if (BANNED.some((word) => lower.includes(word))) return false;
  const numbers = text.match(/\d+/g)?.map((item) => Number(item)) ?? [];
  return numbers.every((number) => allowed.includes(number));
}

export function answerFromPlans(projects: Project[], question: string, plans: Plan[]): Answer {
  const asked = question.trim();
  const mixed = /\band\b|\bplus\b|\bhow many\b/i.test(asked);
  if (!mixed && /\bcritical path\b/i.test(asked)) {
    return progressCard(asked, "Critical path is not available.", "", "");
  }
  if (!mixed && asksProgress(asked)) {
    const progress = progressAnswer(projects, asked);
    if (progress) return progress;
  }
  const spans = partSpans(asked, plans);
  return compose(asked, plans.map((plan, index) => run(projects, keepNamed(asked, plan, plans, spans, index))));
}

function progressAnswer(projects: Project[], question: string): Answer | null {
  const rows = projects.flatMap((project) =>
    project.datasets.flatMap((dataset) => {
      if (dataset.preset !== "doxel-progress") return [];
      const version = dataset.versions.find((item) => item.current);
      if (!version) return [];
      return version.records.map((record) => ({ project, dataset, version, record }));
    }),
  );
  if (rows.length === 0) return null;
  const dates = [...new Set(rows.map((row) => row.record.reportDate || "").filter(Boolean))].sort();
  const latest = dates.at(-1) ?? "";
  const current = rows.filter((row) => (row.record.reportDate || "") === latest);
  const trade = namedTrade(question, current.map((row) => row.record.tradeRaw || row.record.trade || ""));
  const place = namedPlace(question, current.flatMap((row) => [row.record.floorRaw || "", row.record.zoneRaw || ""]));
  const category = namedCategory(question, current.map((row) => row.record.category || ""));
  const source = rows[0]?.dataset.name ?? "Doxel progress";
  if (/\btrend\b/i.test(question) && dates.length < 3) {
    return progressCard(question, "There is no trend yet.", latest, source);
  }
  if (place) {
    const placed = current.filter((row) => placeRows(row.record, place, trade, category));
    if (placed.length === 0) {
      const known = current.some((row) => placeHit(row.record, place));
      return progressCard(question, known ? placeGap(place) : "That progress is not in the latest capture.", latest, source);
    }
    if (placed.length !== 1 || mixedUnits(placed.map((row) => row.record))) {
      return progressCard(question, placeGap(place), latest, source);
    }
    return progressLead(question, placed[0].record, trade, category, place, latest, placed[0].dataset.name);
  }
  const grain = current.filter((row) => sameGrain(row.record, trade, ""));
  if (grain.length !== 1) {
    return progressCard(question, "That progress is not in the latest capture.", latest, source);
  }
  return progressLead(question, grain[0].record, trade, "", "", latest, grain[0].dataset.name);
}

function progressLead(question: string, record: ImportRecord, trade: string, category: string, place: string, latest: string, source: string): Answer {
  const installed = record.total ? (record.installed ?? 0) / record.total : null;
  if (installed === null) return progressCard(question, "That progress is not in the latest capture.", latest, source);
  const name = [trade || (place ? "" : "Overall"), category].filter(Boolean).join(" ") || "Overall";
  const where = place ? ` in ${place}` : "";
  const planned = record.planned;
  const days = record.aheadBehind;
  let lead = `${name} progress${where} is ${pct(installed)} installed`;
  if (planned === null || planned === undefined) lead += ". The schedule comparison is not available.";
  else {
    lead += ` and ${pct(planned)} planned`;
    if (days === null || days === undefined) lead += ".";
    else if (days < 0) lead += `, ${Math.abs(days)} days behind.`;
    else if (days > 0) lead += `, ${days} days ahead.`;
    else lead += ", even with the plan.";
  }
  return progressCard(question, lead, latest, source);
}

function placeGap(place: string) {
  return `This capture has no single progress total for ${place}.`;
}

function placeHit(record: ImportRecord, place: string) {
  const floor = (record.floorRaw || "").trim();
  const zone = (record.zoneRaw || "").trim();
  return zone.toLowerCase() === place.toLowerCase() || floor.toLowerCase() === place.toLowerCase();
}

function placeRows(record: ImportRecord, place: string, trade: string, category: string) {
  if (!placeHit(record, place)) return false;
  const zone = (record.zoneRaw || "").trim();
  const floor = (record.floorRaw || "").trim();
  if (floor.toLowerCase() === place.toLowerCase() && !rollupPlace(zone) && zone.toLowerCase() !== place.toLowerCase()) return false;
  const tradeName = (record.tradeRaw || record.trade || "").toLowerCase();
  if (trade && tradeName !== trade.toLowerCase()) return false;
  const rowCategory = (record.category || "").trim();
  if (category) return rowCategory.toLowerCase() === category.toLowerCase();
  return rowCategory.toLowerCase() === "all";
}

function mixedUnits(records: ImportRecord[]) {
  return new Set(records.map((record) => (record.unit || "").trim().toLowerCase()).filter(Boolean)).size > 1;
}

function sameGrain(record: ImportRecord, trade: string, place: string) {
  const tradeName = (record.tradeRaw || record.trade || "").toLowerCase();
  const wantTrade = (trade || "Overall").toLowerCase();
  if (tradeName !== wantTrade) return false;
  const floor = (record.floorRaw || "").trim();
  const zone = (record.zoneRaw || "").trim();
  const category = (record.category || "").trim();
  if (!place) return category.toLowerCase() === "all" && rollupPlace(floor) && rollupPlace(zone);
  if (zone.toLowerCase() === place.toLowerCase()) return category.toLowerCase() === "all" || !trade;
  if (floor.toLowerCase() === place.toLowerCase() && rollupPlace(zone)) return category.toLowerCase() === "all";
  return false;
}

function rollupPlace(raw: string) {
  const key = raw.trim().toLowerCase();
  return key === "" || key === "all";
}

function namedTrade(question: string, trades: string[]) {
  const text = question.toLowerCase();
  return [...new Set(trades.filter(Boolean))].sort((a, b) => b.length - a.length).find((trade) => trade.toLowerCase() !== "overall" && text.includes(trade.toLowerCase())) ?? "";
}

function namedPlace(question: string, places: string[]) {
  const text = question.toLowerCase();
  return [...new Set(places.filter((place) => place && !rollupPlace(place)))].sort((a, b) => b.length - a.length).find((place) => text.includes(place.toLowerCase())) ?? "";
}

function namedCategory(question: string, categories: string[]) {
  const text = question.toLowerCase();
  return [...new Set(categories.filter((category) => category && category.toLowerCase() !== "all"))].sort((a, b) => b.length - a.length).find((category) => text.includes(category.toLowerCase())) ?? "";
}

function pct(value: number) {
  const rounded = Math.round(value * 1000) / 10;
  return `${rounded}%`;
}

function progressCard(question: string, lead: string, asOf: string, source: string): Answer {
  return {
    question,
    lead,
    rest: "",
    scopes: [],
    asOf: asOf ? longDate(asOf) : "",
    sourceLine: asOf && source ? `${source} · ${longDate(asOf)}` : "",
    visual: "none",
    cardTitle: "",
    list: [],
    evidence: [],
    more: 0,
    rank: [],
    line: [],
    callout: "",
    gaps: [],
    followups: [],
  };
}

function keepNamed(question: string, plan: Plan, plans: Plan[], spans: { start: number; end: number }[], index: number): Plan {
  const next = { ...plan };
  const whole = folded(question);
  const span = spans[index] ?? { start: 0, end: whole.length };
  const piece = whole.slice(span.start, span.end);
  for (const key of ["place", "trade", "company", "project"] as const) {
    const name = folded(next[key]);
    if (!name) continue;
    if (!whole.includes(name)) {
      next[key] = "";
      continue;
    }
    if (plans.length === 1) continue;
    const namedHere = piece.includes(name) || folded(plan.text).includes(name);
    if (!namedHere) next[key] = "";
  }
  const words = plans.length === 1 ? whole : piece || folded(plan.text) || whole;
  const asked = askedKind(words);
  if (asked && (next.ask === "count" || next.ask === "list")) next.ask = asked;
  const meaning = askedMeaning(words);
  if (meaning) next.meaning = meaning;
  if (/\bpunch\b/.test(words)) next.source = "procore-punch";
  else if (/\brfis?\b/.test(words)) next.source = "procore-rfi";
  return next;
}

function partSpans(question: string, plans: Plan[]) {
  const whole = folded(question);
  const found = plans.map((plan) => {
    const own = folded(plan.text);
    const at = own ? whole.indexOf(own) : -1;
    return at;
  });
  if (plans.length > 1 && found.some((at) => at < 0)) {
    const clauses = clauseSpans(whole);
    if (clauses.length === plans.length) return clauses;
  }
  return plans.map((_, index) => {
    const start = found[index] >= 0 ? found[index] : index === 0 ? 0 : (found[index - 1] >= 0 ? found[index - 1] : 0);
    const next = found.slice(index + 1).find((at) => at >= 0);
    const end = next ?? whole.length;
    return { start, end: Math.max(start, end) };
  });
}

function clauseSpans(whole: string) {
  const cuts = [0];
  const split = /,\s*and\s+|\s+and\s+|,\s*plus\s+|\s+plus\s+|;\s+/g;
  let match = split.exec(whole);
  while (match) {
    cuts.push(match.index + match[0].length);
    match = split.exec(whole);
  }
  if (cuts.length === 1) return [{ start: 0, end: whole.length }];
  return cuts.map((start, index) => ({
    start,
    end: index + 1 < cuts.length ? cuts[index + 1] : whole.length,
  }));
}

function askedKind(text: string): "count" | "list" | "" {
  if (/\bhow many\b|\bhow much\b|\bcount\b/.test(text)) return "count";
  if (/\b(show|list|see the records|which records)\b/.test(text)) return "list";
  return "";
}

function askedMeaning(text: string): "open" | "closed" | "draft" | "" {
  if (/\bclosed\b/.test(text) && !/\bopen\b/.test(text)) return "closed";
  if (/\bdraft\b/.test(text)) return "draft";
  if (/\b(open|outstanding)\b/.test(text)) return "open";
  return "";
}

export function holdsEarlier(question: string, earlier: string, names: string[]) {
  const next = folded(question);
  if (asksNew(next)) return false;
  const before = folded(earlier);
  return names.every((name) => {
    const foldedName = folded(name);
    if (!foldedName || !next.includes(foldedName)) return true;
    return before.includes(foldedName);
  });
}

function asksNew(text: string) {
  return !/\b(are you sure|you sure|is that right|that cannot be|that can't be)\b/.test(text);
}

export function scopeNames(projects: Project[]) {
  const names = new Set<string>();
  for (const project of projects) {
    names.add(project.name);
    for (const place of project.locations) names.add(place.name);
    for (const trade of project.trades) names.add(trade);
    for (const company of project.companies) names.add(company);
  }
  return [...names];
}

function folded(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function compose(question: string, results: PartResult[]): Answer {
  const answered = results.filter((result) => result.plan.ask !== "missing");
  const missing = results.filter((result) => result.plan.ask === "missing");
  const leads: string[] = [];
  const rests: string[] = [];
  const gaps: string[] = [];
  const allowed = allowedNumbers(results);
  for (const result of answered) {
    const sentence = finding(result);
    if (sentence && sentenceOk(sentence, allowed)) leads.push(sentence);
    if (result.aside && sentenceOk(result.aside, allowed)) gaps.push(result.aside);
    if (result.plan.ask === "trend" && result.points.length < 3) {
      const note = "There is no trend yet.";
      if (sentenceOk(note, allowed)) rests.push(note);
    }
  }
  for (const result of missing) {
    const sentence = `${result.plan.missing} isn't in the data, so that part has no answer.`;
    if (sentenceOk(sentence, allowed)) {
      if (leads.length === 0 && gaps.length === 0 && rests.length === 0) leads.push(sentence);
      else gaps.push(sentence);
    }
  }
  const visual = pickVisual(answered);
  const primary = answered.find((result) => result.plan.ask === visualAsk(visual)) ?? answered[0];
  const rows = primary ? listRows(sortFacts(primary.facts, primary.plan)) : [];
  const shown = visual === "list" ? rows.slice(0, primary?.plan.limit ?? 10) : [];
  const rank = visual === "rank" && primary ? primary.rank.slice(0, primary.plan.limit ?? 10) : [];
  const callout = calloutFor(answered.flatMap((result) => result.facts));
  const card: Answer = {
    question,
    lead: leads[0] ?? "",
    rest: [leads.slice(1).join(" "), rests.join(" ")].filter(Boolean).join(" "),
    scopes: [...new Set(answered.map(scopeLine).filter(Boolean))],
    asOf: asOfLine(answered),
    sourceLine: visual === "list" ? "" : fileLine(answered),
    visual,
    cardTitle: primary ? cardTitle(primary) : "",
    list: shown,
    evidence: visual === "list" ? [] : rows,
    more: visual === "list" ? Math.max(0, rows.length - shown.length) : 0,
    rank,
    line: visual === "line" && primary ? primary.points : [],
    callout: callout && sentenceOk(callout, allowed) ? callout : "",
    gaps: gaps.filter((gap) => sentenceOk(gap, allowed)),
    followups: [],
  };
  return card;
}

function pickVisual(results: PartResult[]): Answer["visual"] {
  if (results.some((result) => result.plan.ask === "list")) return "list";
  if (results.some((result) => result.plan.ask === "group")) return "rank";
  if (results.some((result) => result.plan.ask === "trend" && result.points.length >= 3)) return "line";
  return "none";
}

function visualAsk(visual: Answer["visual"]): PlanAsk {
  if (visual === "list") return "list";
  if (visual === "rank") return "group";
  if (visual === "line") return "trend";
  return "count";
}

function finding(result: PartResult) {
  const { plan, facts } = result;
  if (plan.ask === "group") {
    const rows = result.rank;
    if (rows.length === 0) return `0 ${noun(plan.source, 0)} ${state(plan)}.`;
    const top = rows[0];
    const tied = rows.filter((row) => row.count === top.count);
    const name = noun(plan.source, top.count);
    if (tied.length > 1) {
      return tied.length === 2
        ? `${tied[0].label} and ${tied[1].label} each have ${top.count} ${name} ${state(plan)}.`
        : `${tied.length} ${groupNoun(plan.groupBy)} each have ${top.count} ${name} ${state(plan)}.`;
    }
    return `${top.label} has the most, with ${top.count} ${name} ${state(plan)}.`;
  }
  const count = plan.ask === "trend" ? result.points.at(-1)?.count ?? facts.length : facts.length;
  if (plan.limit && count > plan.limit) {
    return `${plan.limit} of ${count} ${noun(plan.source, count)} ${be(count)} ${state(plan)}${where(plan)}.`;
  }
  return `${count} ${noun(plan.source, count)} ${be(count)} ${state(plan)}${where(plan)}.`;
}

function scopeLine(result: PartResult) {
  const { plan } = result;
  const bits: string[] = [];
  if (plan.meaning === "any") bits.push("Across all statuses");
  else if (plan.overdue) bits.push("Overdue");
  else bits.push(meaningLabel(plan.meaning));
  const source = sourceLabel(plan.source);
  if (source) bits.push(source);
  if (plan.place) bits.push(plan.place);
  if (plan.trade) bits.push(plan.trade);
  if (plan.company) bits.push(plan.company);
  if (plan.project) bits.push(plan.project);
  return bits.join(" · ");
}

function fileLine(results: PartResult[]) {
  const files = new Map<string, Set<string>>();
  for (const result of results) {
    if (result.plan.ask === "missing") continue;
    for (const file of result.files) {
      const dates = files.get(file.name) ?? new Set<string>();
      if (file.asOf) dates.add(file.asOf);
      files.set(file.name, dates);
    }
  }
  const names = [...files.keys()];
  if (names.length === 0) return "";
  const dates = [...new Set([...files.values()].flatMap((set) => [...set]))];
  if (dates.length > 1) return `${names.join(" · ")} · Each row uses its own export date`;
  if (dates.length === 1) return `${names.join(" · ")} · ${longDate(dates[0])}`;
  return names.join(" · ");
}

function asOfLine(results: PartResult[]) {
  const dates = [...new Set(results.flatMap((result) => result.facts.map((fact) => fact.asOf)).filter(Boolean))].sort();
  if (dates.length === 1) return longDate(dates[0]);
  if (dates.length > 1) return "Each row uses its own export date";
  return "";
}

function cardTitle(result: PartResult) {
  if (result.plan.ask === "list") return result.plan.overdue ? "Overdue first" : "Records";
  if (result.plan.ask === "group") return `By ${groupNoun(result.plan.groupBy)}, most first`;
  if (result.plan.ask === "trend") return "Same measure at each export";
  return "";
}

function calloutFor(facts: Fact[]) {
  const late = facts.filter((fact) => fact.overdueDays !== null);
  if (late.length === 0) return "";
  const worst = Math.max(...late.map((fact) => fact.overdueDays ?? 0));
  const hits = late.filter((fact) => fact.overdueDays === worst);
  if (hits.length !== 1) return "";
  const fact = hits[0];
  const place = fact.place ? ` in ${fact.place}` : "";
  const next = fact.ball ? ` ${fact.ball} has it next.` : "";
  return `${fact.source} ${fact.key}${place} is ${worst} ${worst === 1 ? "day" : "days"} overdue.${next}`;
}

function run(projects: Project[], plan: Plan): PartResult {
  if (plan.ask === "missing") return { plan, facts: [], files: [], aside: "", points: [], rank: [] };
  const files = filesUsed(projects, plan);
  if (plan.ask === "trend") {
    const points = trendPoints(projects, plan);
    const facts = filterFacts(currentFacts(projects), plan);
    return { plan, facts, files, aside: aside(projects, plan, facts), points, rank: [] };
  }
  const facts = filterFacts(currentFacts(projects), plan);
  const rank = plan.ask === "group" ? rankRows(projects, plan, facts) : [];
  return { plan, facts, files, aside: aside(projects, plan, facts), points: [], rank };
}

function filesUsed(projects: Project[], plan: Plan) {
  const files: { name: string; asOf: string }[] = [];
  for (const project of projects) {
    for (const dataset of project.datasets) {
      const version = dataset.versions.find((item) => item.current);
      if (!version) continue;
      if (!presetMatches(dataset.preset, plan.source)) continue;
      files.push({ name: dataset.name || sourceLabel(plan.source), asOf: version.exportDate });
    }
  }
  return files;
}

function presetMatches(preset: PresetId | "", source: Plan["source"]) {
  if (!source) return true;
  if (source === "issues") return preset === "acc-issues" || preset === "cxalloy-issues";
  return preset === source;
}

function aside(projects: Project[], plan: Plan, matched: Fact[]) {
  const pool = filterFacts(currentFacts(projects), { ...plan, overdue: false, olderThanDays: null });
  if (plan.overdue) {
    const blank = pool.filter((fact) => fact.meaning === "open" && !fact.due).length;
    if (blank > 0) return `${blank} ${noun(plan.source, blank)} ${blank === 1 ? "has" : "have"} no due date, so ${blank === 1 ? "it is" : "they are"} not in the overdue count.`;
  }
  if (plan.olderThanDays !== null) {
    const blank = pool.filter((fact) => !fact.created).length;
    if (blank > 0 && matched.length + blank > matched.length) {
      return `${blank} ${noun(plan.source, blank)} ${blank === 1 ? "has" : "have"} no created date, so ${blank === 1 ? "it is" : "they are"} not in this count.`;
    }
  }
  return "";
}

function filterFacts(facts: Fact[], plan: Plan) {
  return facts.filter((fact) => {
    if (plan.project && fact.projectName.toLowerCase() !== plan.project.toLowerCase()) return false;
    if (plan.source === "issues" && fact.preset !== "acc-issues" && fact.preset !== "cxalloy-issues") return false;
    if (plan.source && plan.source !== "issues" && fact.preset !== plan.source) return false;
    if (plan.meaning !== "any" && fact.meaning !== plan.meaning) return false;
    if (plan.place && fact.place.toLowerCase() !== plan.place.toLowerCase()) return false;
    if (plan.trade && fact.trade.toLowerCase() !== plan.trade.toLowerCase()) return false;
    if (plan.company && fact.company.toLowerCase() !== plan.company.toLowerCase()) return false;
    if (plan.overdue && fact.overdueDays === null) return false;
    if (plan.olderThanDays !== null && (fact.daysOpen === null || fact.daysOpen <= plan.olderThanDays)) return false;
    return true;
  });
}

function trendPoints(projects: Project[], plan: Plan) {
  const dates = new Map<string, number>();
  for (const project of projects) {
    for (const dataset of project.datasets) {
      for (const version of dataset.versions) {
        const facts = filterFacts(versionFacts(project, dataset, version.exportDate, version.records), plan);
        dates.set(version.exportDate, (dates.get(version.exportDate) ?? 0) + facts.length);
      }
    }
  }
  return [...dates.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, count]) => ({ date, count }));
}

function rankRows(projects: Project[], plan: Plan, matched: Fact[]): RankRow[] {
  const wider = filterFacts(currentFacts(projects), { ...plan, meaning: "any", overdue: false, olderThanDays: null });
  const groups = new Map<string, Fact[]>();
  for (const fact of matched) {
    const label = groupLabel(fact, plan.groupBy);
    if (!label) continue;
    const rows = groups.get(label) ?? [];
    rows.push(fact);
    groups.set(label, rows);
  }
  return [...groups.entries()]
    .map(([label, facts]) => ({
      label,
      count: facts.length,
      total: wider.filter((fact) => groupLabel(fact, plan.groupBy) === label).length,
      overdue: facts.filter((fact) => fact.overdueDays !== null).length,
      asOf: [...new Set(facts.map((fact) => fact.asOf))].sort().at(-1) ?? "",
      source: facts[0]?.source ?? "",
      color: facts[0]?.color ?? "#9A9A96",
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function listRows(facts: Fact[]): ListRow[] {
  return facts.map((fact) => ({
    projectId: fact.projectId,
    datasetId: fact.datasetId,
    key: fact.key,
    title: fact.title,
    place: fact.place || fact.locationRaw,
    due: fact.due ? longDate(fact.due) : "",
    overdue: fact.overdueDays === null ? "" : `${fact.overdueDays} ${fact.overdueDays === 1 ? "day" : "days"} overdue`,
    ball: fact.ball,
    status: fact.statusRaw || meaningLabel(fact.meaning),
    source: fact.source,
    color: fact.color,
  }));
}

function sortFacts(factsIn: Fact[], plan: Plan) {
  const facts = [...factsIn];
  if (plan.sort === "oldest") facts.sort((a, b) => (a.created || "9999").localeCompare(b.created || "9999"));
  else facts.sort((a, b) => (b.overdueDays ?? -1) - (a.overdueDays ?? -1) || a.key.localeCompare(b.key));
  return facts;
}

function currentFacts(projects: Project[]) {
  const facts: Fact[] = [];
  for (const project of projects) {
    for (const dataset of project.datasets) {
      const version = dataset.versions.find((item) => item.current);
      if (!version) continue;
      facts.push(...versionFacts(project, dataset, version.exportDate, version.records));
    }
  }
  return facts;
}

function versionFacts(project: Project, dataset: Dataset, asOf: string, records: ImportRecord[]) {
  const places = new Map(placeOptions(project).map((place) => [place.id, place.label]));
  return records.filter((record) => record.key).map((record) => toFact(project, dataset, asOf, record, places));
}

function toFact(project: Project, dataset: Dataset, asOf: string, record: ImportRecord, places: Map<string, string>): Fact {
  const due = record.due ?? "";
  const created = record.created ?? "";
  const overdueDays = record.meaning === "open" && due && due < asOf ? daysBetween(due, asOf) : null;
  const daysOpen = record.meaning === "open" && created && created <= asOf ? daysBetween(created, asOf) : null;
  return {
    projectId: project.id,
    projectName: project.name,
    datasetId: dataset.id,
    preset: dataset.preset || "",
    source: sourceName(dataset.preset || "", dataset.name),
    color: sourceColor(dataset.preset || ""),
    asOf,
    key: record.key,
    title: record.title,
    meaning: record.meaning,
    place: record.placeId ? places.get(record.placeId) ?? "" : "",
    locationRaw: record.locationRaw,
    trade: record.trade ?? "",
    company: record.company ?? "",
    ball: record.ball,
    due,
    created,
    statusRaw: record.statusRaw,
    overdueDays,
    daysOpen,
  };
}

function noun(source: Plan["source"], count: number) {
  if (source === "procore-rfi") return count === 1 ? "RFI" : "RFIs";
  if (source === "procore-punch") return count === 1 ? "punch item" : "punch items";
  if (source === "acc-issues" || source === "cxalloy-issues" || source === "issues") return count === 1 ? "issue" : "issues";
  return count === 1 ? "item" : "items";
}

function state(plan: Plan) {
  if (plan.overdue) return "overdue";
  if (plan.meaning === "open") return "open";
  if (plan.meaning === "closed") return "closed";
  if (plan.meaning === "draft") return "draft";
  return "in the current file";
}

function where(plan: Plan) {
  const bits = [plan.place, plan.trade, plan.company, plan.project].filter(Boolean);
  return bits.length ? ` in ${bits.join(", ")}` : "";
}

function be(count: number) {
  return count === 1 ? "is" : "are";
}

function groupNoun(group: Plan["groupBy"]) {
  if (group === "trade") return "trades";
  if (group === "company") return "companies";
  if (group === "project") return "projects";
  if (group === "source") return "sources";
  return "places";
}

function groupLabel(fact: Fact, group: Plan["groupBy"]) {
  if (group === "trade") return fact.trade;
  if (group === "company") return fact.company;
  if (group === "project") return fact.projectName;
  if (group === "source") return fact.source;
  return fact.place;
}

function sourceName(preset: PresetId, datasetName: string) {
  if (preset === "procore-rfi" || preset === "procore-punch") return "Procore";
  if (preset === "acc-issues") return "ACC";
  if (preset === "cxalloy-issues") return "CxAlloy";
  if (preset === "doxel-progress") return "Doxel";
  return datasetName;
}

function sourceLabel(source: Plan["source"]) {
  if (source === "procore-rfi") return "Procore RFIs";
  if (source === "procore-punch") return "Procore punch";
  if (source === "acc-issues") return "ACC issues";
  if (source === "cxalloy-issues") return "CxAlloy issues";
  if (source === "doxel-progress") return "Doxel progress";
  if (source === "issues") return "Issues";
  return "";
}

function sourceColor(preset: PresetId) {
  if (preset === "procore-rfi" || preset === "procore-punch") return "#F2A36B";
  if (preset === "acc-issues") return "#E98BB4";
  if (preset === "cxalloy-issues") return "#5EC8B8";
  return "#9A9A96";
}

function daysBetween(from: string, to: string) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86400000);
}

function allowedNumbers(results: PartResult[]) {
  const numbers = [0, 1, 2, 3, 10];
  for (const result of results) {
    numbers.push(result.facts.length, result.points.length);
    for (const fact of result.facts) {
      if (fact.overdueDays !== null) numbers.push(fact.overdueDays);
      if (fact.daysOpen !== null) numbers.push(fact.daysOpen);
      const keyNumber = Number(fact.key);
      if (fact.key.trim() && String(keyNumber) === fact.key.trim()) numbers.push(keyNumber);
    }
    for (const point of result.points) numbers.push(point.count);
    for (const row of result.rank) numbers.push(row.count, row.total, row.overdue);
    const asideNumbers = result.aside.match(/\d+/g)?.map((item) => Number(item)) ?? [];
    numbers.push(...asideNumbers);
  }
  return numbers;
}
