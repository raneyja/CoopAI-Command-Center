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
  aside: string;
  points: { date: string; count: number }[];
  rank: RankRow[];
};

export function sentenceOk(text: string, allowed: number[]) {
  const lower = text.toLowerCase();
  if (BANNED.some((word) => lower.includes(word))) return false;
  const numbers = text.match(/\d+/g)?.map((item) => Number(item)) ?? [];
  return numbers.every((number) => allowed.includes(number));
}

export function alignScope(question: string, plan: Plan): Plan {
  const next = { ...plan };
  const own = plan.text || question;
  if (next.ask !== "missing" && /\bopen\b/i.test(own) && next.meaning === "any" && !/\b(all|every|total)\b/i.test(own)) {
    next.meaning = "open";
  }
  const top = /\btop\s+(\d+)\b/i.exec(own);
  if (top && next.ask !== "missing") next.limit = Number(top[1]);
  if (next.ask === "count" && !next.groupBy && (next.limit || wantsRecords(own))) next.ask = "list";
  return next;
}

export function buildAnswer(projects: Project[], question: string): Answer {
  const asked = question.trim();
  if (!asked) return emptyAnswer(asked);
  const plans = clauses(asked).map((text) => alignScope(asked, interpret(text, projects)));
  return answerFromPlans(projects, asked, plans);
}

export function answerFromPlans(projects: Project[], question: string, plans: Plan[]): Answer {
  const asked = question.trim();
  const aligned = plans.map((plan) => alignScope(asked, plan));
  return compose(asked, aligned.map((plan) => run(projects, plan)));
}

export function suggestions(projects: Project[]) {
  const facts = currentFacts(projects);
  if (facts.length === 0) return [];
  const lines: string[] = [];
  if (facts.some((fact) => fact.preset === "procore-punch")) lines.push("What's still open on punch?");
  if (facts.some((fact) => fact.preset === "procore-rfi")) lines.push("Which RFIs are overdue?");
  if (facts.some((fact) => fact.preset === "acc-issues" || fact.preset === "cxalloy-issues")) lines.push("Which issues are open?");
  if (projects.length > 1) lines.push("Which project has the most open items?");
  else if (new Set(facts.map((fact) => fact.place).filter(Boolean)).size > 1) lines.push("Where are the open items?");
  return lines.slice(0, 3);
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
  const followups = followupsFor(question, answered);
  const card: Answer = {
    question,
    lead: leads[0] ?? "",
    rest: [leads.slice(1).join(" "), rests.join(" ")].filter(Boolean).join(" "),
    scopes: [...new Set(answered.map(scopeLine).filter(Boolean))],
    asOf: asOfLine(answered),
    visual,
    cardTitle: primary ? cardTitle(primary) : "",
    list: shown,
    evidence: visual === "none" ? rows.slice(0, 10) : [],
    more: visual === "list" ? Math.max(0, rows.length - shown.length) : 0,
    rank,
    line: visual === "line" && primary ? primary.points : [],
    callout: callout && sentenceOk(callout, allowed) ? callout : "",
    gaps: gaps.filter((gap) => sentenceOk(gap, allowed)),
    followups: followups.filter((line) => sentenceOk(line, allowed)).slice(0, 3),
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

function followupsFor(question: string, results: PartResult[]) {
  const facts = results.flatMap((result) => result.facts);
  const lines: string[] = [];
  const place = most(facts, (fact) => fact.place);
  const trade = most(facts, (fact) => fact.trade);
  const source = results.find((result) => result.facts.length)?.plan.source ?? "";
  if (place && !new RegExp(`\\b${escapeReg(place)}\\b`, "i").test(question)) lines.push(`What's open in ${place}?`);
  if (trade && !new RegExp(`\\b${escapeReg(trade)}\\b`, "i").test(question)) lines.push(`What's open for ${trade}?`);
  const late = facts.filter((fact) => fact.overdueDays !== null).sort((a, b) => (b.overdueDays ?? 0) - (a.overdueDays ?? 0))[0];
  if (late && !new RegExp(`\\b${escapeReg(late.key)}\\b`).test(question)) lines.push(`Show ${late.source} ${late.key}`);
  if (results.every((result) => result.plan.ask !== "list") && facts.length > 0) lines.push(`Show the ${noun(source, 2)}`);
  return [...new Set(lines)];
}

function run(projects: Project[], plan: Plan): PartResult {
  if (plan.ask === "missing") return { plan, facts: [], aside: "", points: [], rank: [] };
  if (plan.ask === "trend") {
    const points = trendPoints(projects, plan);
    const facts = filterFacts(currentFacts(projects), plan);
    return { plan, facts, aside: aside(projects, plan, facts), points, rank: [] };
  }
  const facts = filterFacts(currentFacts(projects), plan);
  const rank = plan.ask === "group" ? rankRows(projects, plan, facts) : [];
  return { plan, facts, aside: aside(projects, plan, facts), points: [], rank };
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

function interpret(text: string, projects: Project[]): Plan {
  const missing = missingTopic(text);
  const base = blankPlan(text);
  if (missing) return { ...base, ask: "missing", missing };
  const named = namedThings(text, projects);
  const groupBy = groupOf(text, projects);
  const overdue = /\b(overdue|past due)\b/i.test(text);
  const older = /\b(?:older|open)\s+longer\s+than\s+(\d+)\s+days\b/i.exec(text) ?? /\bmore than\s+(\d+)\s+days\b/i.exec(text);
  const meaning = meaningFor(text);
  let ask: PlanAsk = "count";
  if (/\b(over time|trend|each week|history)\b/i.test(text)) ask = "trend";
  else if (groupBy && !named.place) ask = "group";
  else if (wantsRecords(text) || (/\b(what|anything|still|overdue)\b/i.test(text) && !/\bhow many\b/i.test(text))) ask = "list";
  else if (groupBy) ask = "group";
  return {
    ...base,
    ask,
    meaning: overdue ? "open" : meaning,
    overdue,
    olderThanDays: older ? Number(older[1]) : null,
    sort: /\boldest\b/i.test(text) ? "oldest" : overdue ? "overdue" : "count",
    source: sourceOf(text),
    place: named.place,
    trade: named.trade,
    company: named.company,
    project: named.project,
    groupBy: named.place ? "" : groupBy,
  };
}

function namedThings(text: string, projects: Project[]) {
  const places = projects.flatMap((project) => placeOptions(project).map((place) => place.label));
  const trades = projects.flatMap((project) => project.trades);
  const companies = projects.flatMap((project) => project.companies);
  const names = projects.map((project) => project.name);
  return {
    place: longestMatch(text, places),
    trade: longestMatch(text, trades),
    company: longestMatch(text, companies),
    project: projects.length > 1 ? longestMatch(text, names) : "",
  };
}

function longestMatch(text: string, names: string[]) {
  const sorted = [...new Set(names.map((name) => name.trim()).filter((name) => name.length >= 3))].sort((a, b) => b.length - a.length);
  for (const name of sorted) {
    const needle = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${needle}\\b`, "i").test(text)) return name;
  }
  return "";
}

function groupOf(text: string, projects: Project[]): Plan["groupBy"] {
  if (/\b(which projects?|by project)\b/i.test(text)) return "project";
  if (projects.length > 1 && /\bmost open\b/i.test(text)) return "project";
  if (/\b(where|by (area|hall|place|location)|which (area|hall|place|location))\b/i.test(text)) return "place";
  if (/\b(by trade|which trades?)\b/i.test(text)) return "trade";
  if (/\b(by company|which compan(?:y|ies))\b/i.test(text)) return "company";
  if (/\bby source\b/i.test(text)) return "source";
  return "";
}

function sourceOf(text: string): Plan["source"] {
  if (/\brfis?\b/i.test(text)) return "procore-rfi";
  if (/\bpunch\b/i.test(text)) return "procore-punch";
  if (/\bacc\b|autodesk/i.test(text)) return "acc-issues";
  if (/\bcxalloy\b/i.test(text)) return "cxalloy-issues";
  if (/\bissues?\b/i.test(text)) return "issues";
  return "";
}

function meaningFor(text: string): Meaning | "any" {
  if (/\bclosed\b/i.test(text) && !/\bopen\b/i.test(text)) return "closed";
  if (/\bdrafts?\b/i.test(text)) return "draft";
  if (/\b(open|still|left|outstanding|overdue)\b/i.test(text)) return "open";
  return "any";
}

function missingTopic(text: string) {
  if (/\b(schedule|critical path|baseline|primavera|\bp6\b|substantial)\b/i.test(text)) return "A schedule";
  if (/\b(doxel|installed|progress|percent complete)\b/i.test(text)) return "Progress";
  if (/\b(ppc|touchplan|commitment)\b/i.test(text)) return "A look-ahead";
  if (/\b(drawing|drawings|document)\b/i.test(text)) return "Drawings";
  if (/\bsafety\b/i.test(text)) return "Safety";
  if (/\b(payment|billing|invoice)\b/i.test(text)) return "Payments";
  if (/\bsubmittals?\b/i.test(text)) return "Submittals";
  if (/\b(functional test|test attempt)\b/i.test(text)) return "Commissioning tests";
  return "";
}

function wantsRecords(text: string) {
  if (/\bwhich\s+(project|projects|trade|trades|company|companies|area|areas|hall|halls|place|places)\b/i.test(text)) return false;
  return /\b(show|list|who)\b|\bthe ones\b|\bwhich\b/i.test(text);
}

function clauses(question: string) {
  const parts = question
    .split(/\?|(?:,|\band\b)\s+(?=(?:when|what|how|which|who|show|list|is|are|where|anything)\b)/i)
    .map((part) => part.replace(/[?]+$/g, "").trim())
    .filter((part) => part.length > 1);
  return parts.length ? parts : [question.trim()];
}

function blankPlan(text: string): Plan {
  return {
    text,
    ask: "count",
    meaning: "any",
    overdue: false,
    olderThanDays: null,
    limit: null,
    sort: "count",
    source: "",
    place: "",
    trade: "",
    company: "",
    project: "",
    groupBy: "",
    missing: "",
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
  return datasetName;
}

function sourceLabel(source: Plan["source"]) {
  if (source === "procore-rfi") return "Procore RFIs";
  if (source === "procore-punch") return "Procore punch";
  if (source === "acc-issues") return "ACC issues";
  if (source === "cxalloy-issues") return "CxAlloy issues";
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

function most(facts: Fact[], pick: (fact: Fact) => string) {
  const counts = new Map<string, number>();
  for (const fact of facts) {
    const label = pick(fact);
    if (!label) continue;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? "";
}

function escapeReg(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function emptyAnswer(question: string): Answer {
  return {
    question,
    lead: "",
    rest: "",
    scopes: [],
    asOf: "",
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
