import { longDate, meaningLabel, placeOptions } from "./import";
import { locationUnconfirmed } from "./locations";
import { asksProgress, clauseKind, localAnswer, needsPlanner, splitClauses } from "./progress-answer";
import type { Dataset, ImportRecord, Meaning, PresetId, Project } from "./types";

export { asksProgress };

const BANNED = ["catalog", "lookup", "partial", "register", "field", "publication", "not established"];

export type PlanAsk = "list" | "count" | "group" | "trend" | "missing" | "clarify" | "outside";

export type PlanMeasure = "progress" | "finish" | "critical" | "records" | "";

export type PlanGrain = "trade" | "place" | "category" | "project" | "one" | "others" | "";

export type PlanTurn = "stay" | "leave" | "return" | "fresh" | "";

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
  places?: string[];
  trade: string;
  company: string;
  project: string;
  groupBy: "place" | "trade" | "company" | "project" | "source" | "";
  missing: string;
  measure?: PlanMeasure;
  grain?: PlanGrain;
  turn?: PlanTurn;
  excludeTrade?: string;
};

export type AnswerSlots = {
  measure: string;
  source: string;
  status: string;
  place: string;
  trade: string;
  records: string[];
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
  days?: number | null;
  percent?: number | null;
  finish?: string;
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
  slots?: AnswerSlots;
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
  placeId: string;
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

export function sentenceOk(text: string, allowed: number[]) {
  const lower = text.toLowerCase();
  if (lower.includes("no data available")) return false;
  if (BANNED.some((word) => lower.includes(word))) return false;
  const numbers = text.match(/\d+/g)?.map((item) => Number(item)) ?? [];
  return numbers.every((number) => allowed.includes(number));
}

export function answerFromPlans(projects: Project[], question: string, plans: Plan[]): Answer {
  const asked = question.trim();
  const absent = absentSources(projects, asked);
  if (plans.length === 0) {
    const local = localAnswer(projects, asked);
    if (local) return withAbsent(local, absent);
    const mixed = mixedParts(projects, asked, plans);
    if (mixed) return withAbsent(mixed, absent);
    return withAbsent(emptyCompute(asked), absent);
  }
  const mixed = mixedParts(projects, asked, plans);
  if (mixed) return withAbsent(mixed, absent);
  const spans = partSpans(asked, plans);
  return withAbsent(
    compose(asked, plans.map((plan, index) => run(projects, markAbsent(projects, keepAskedScope(projects, asked, keepNamed(asked, plan, plans, spans, index), plans, spans, index))))),
    absent,
  );
}

const LIST_FOLLOW_UPS = new Set([
  "show",
  "show it",
  "show them",
  "show those",
  "show me",
  "show me it",
  "show me them",
  "show me those",
  "list them",
  "list those",
  "which ones",
  "what are they",
  "show the list",
  "show me the list",
  "show results",
  "show the results",
  "show those results",
  "show me the results",
  "list the results",
  "show records",
  "show the records",
  "show me the records",
  "list the records",
]);

const SEE_WORDS = new Set(["show", "list", "me", "the", "those", "them", "it", "these", "results", "result", "records", "record", "ones", "which", "what", "are", "they"]);

export function isListFollowUp(question: string) {
  const text = folded(question).replace(/[?!.,;:]+/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return false;
  if (LIST_FOLLOW_UPS.has(text)) return true;
  const words = text.split(" ");
  if (words.length > 6) return false;
  if (!/^(show|list|which ones|what are they)\b/.test(text)) return false;
  return words.every((word) => SEE_WORDS.has(word));
}

export function namesNewScope(question: string) {
  const text = folded(question);
  return /\b(punch|rfis?|acc|cxalloy|issues?|open|closed|draft|overdue|trade|floor|electrical|mechanical)\b/.test(text);
}

export function followUpAnswer(projects: Project[], question: string, last: Answer): Answer | null {
  void projects;
  if (!isListFollowUp(question) || namesNewScope(question)) return null;
  const keepsShown = last.rank.length > 0 || last.list.length > 0 || (last.visual === "line" && last.line.length > 0);
  if (keepsShown) return { ...last, question };
  if (last.evidence.length === 0) return null;
  return {
    ...last,
    question,
    visual: "list",
    cardTitle: last.cardTitle || "Records",
    list: last.evidence,
    evidence: [],
    more: Math.max(0, last.evidence.length - 10),
    rank: [],
    sourceLine: "",
  };
}

export function keepAskedSources(question: string, plans: Plan[]): Plan[] {
  const named = namedSources(question);
  if (named.length === 0) return plans;
  const records = new Set(["procore-rfi", "procore-punch", "acc-issues", "cxalloy-issues", "issues"]);
  const kept = plans.filter((plan) => !records.has(plan.source) || named.includes(plan.source));
  if (kept.some((plan) => named.includes(plan.source))) return kept;
  const built = planFromQuestion(question);
  return built ? [built] : plans;
}

export function plansFromQuestion(question: string): Plan[] {
  const one = planFromQuestion(question);
  if (one) return [one];
  const clauses = splitClauses(question);
  if (clauses.length < 2) return [];
  const plans = clauses.map((clause) => planFromQuestion(clause));
  return plans.every((plan) => plan) ? plans as Plan[] : [];
}

export function planFromQuestion(question: string): Plan | null {
  const named = namedSources(question).filter((source) => source === "procore-rfi" || source === "procore-punch" || source === "acc-issues" || source === "cxalloy-issues" || source === "issues");
  if (named.length !== 1) return null;
  const text = folded(question);
  const ask = /\b(show|list|see the records|which records|what are they)\b/.test(text) ? "list" : "count";
  const meaning = askedMeaning(text) || "any";
  return {
    text: question,
    ask,
    meaning,
    overdue: /\boverdue\b/.test(text),
    olderThanDays: null,
    limit: null,
    sort: "count",
    source: named[0] ?? "",
    place: "",
    trade: "",
    company: "",
    project: "",
    groupBy: "",
    missing: "",
  };
}

function namedSources(question: string): Plan["source"][] {
  const text = folded(question);
  const found: Plan["source"][] = [];
  if (/\bcxalloy\b/.test(text)) found.push("cxalloy-issues");
  if (/\bacc\b/.test(text)) found.push("acc-issues");
  if (/\brfis?\b/.test(text)) found.push("procore-rfi");
  if (/\bpunch\b/.test(text)) found.push("procore-punch");
  if (/\bdoxel\b/.test(text)) found.push("doxel-progress");
  if (/\b(p6|primavera)\b/.test(text) || /\bthe schedule\b/.test(text)) found.push("p6-schedule");
  return found;
}

function hasCurrent(projects: Project[], source: Plan["source"]) {
  return projects.some((project) =>
    project.datasets.some((dataset) => dataset.preset === source && dataset.versions.some((version) => version.current)),
  );
}

function absentSources(projects: Project[], question: string) {
  return namedSources(question).filter((source) => !hasCurrent(projects, source));
}

function absentSentence(source: Plan["source"]) {
  if (source === "cxalloy-issues") return "CxAlloy issues are not in the files.";
  if (source === "acc-issues") return "ACC issues are not in the files.";
  if (source === "procore-rfi") return "Procore RFIs are not in the files.";
  if (source === "procore-punch") return "Procore punch is not in the files.";
  if (source === "doxel-progress") return "Doxel progress is not in the files.";
  if (source === "p6-schedule") return "The schedule is not in the files.";
  return "";
}

function withAbsent(answer: Answer, absent: Plan["source"][]) {
  if (absent.length === 0) return answer;
  const sentences = absent.map(absentSentence).filter(Boolean);
  if (sentences.length === 0) return answer;
  const onlyMissing = !answer.lead || /^0\b/.test(answer.lead) || /\bitems are in the current file\b/.test(answer.lead);
  if (onlyMissing && absent.length === namedSources(answer.question).length) {
    const extra = absent.includes("cxalloy-issues") ? "CxAlloy is not loaded." : "";
    return {
      ...answer,
      lead: sentences[0],
      rest: [sentences.slice(1).join(" "), extra].filter(Boolean).join(" "),
      sourceLine: "",
      visual: "none" as const,
      list: [],
      evidence: [],
      rank: [],
      more: 0,
      gaps: [],
    };
  }
  const extra = absent.includes("cxalloy-issues") && answer.lead.includes("CxAlloy") && !answer.rest.includes("not loaded") ? "CxAlloy is not loaded." : "";
  return {
    ...answer,
    rest: [answer.rest, extra].filter(Boolean).join(" "),
    gaps: [...answer.gaps, ...sentences.filter((sentence) => !answer.gaps.includes(sentence) && sentence !== answer.lead && !answer.rest.includes(sentence))],
  };
}

function markAbsent(projects: Project[], plan: Plan): Plan {
  if (!plan.source || plan.source === "issues") return plan;
  if (hasCurrent(projects, plan.source)) return plan;
  return { ...plan, ask: "missing", missing: sourceLabel(plan.source) };
}

function mixedParts(projects: Project[], question: string, plans: Plan[]): Answer | null {
  const clauses = splitClauses(question);
  if (clauses.length < 2) return null;
  const kinds = clauses.map(clauseKind);
  if (!kinds.some((kind) => kind === "progress" || kind === "critical" || kind === "unavailable" || kind === "finish" || kind === "risk")) return null;
  const parts = clauses.map((clause, index) => {
    const kind = kinds[index];
    if (kind === "progress" || kind === "critical" || kind === "unavailable" || kind === "finish" || kind === "risk") {
      return localAnswer(projects, clause) ?? compose(clause, []);
    }
    const plan = planForClause(clause, plans[index] ?? plans[0]);
    const kept = markAbsent(projects, keepAskedScope(projects, clause, keepNamed(clause, plan, [plan], [{ start: 0, end: clause.length }], 0), [plan], [{ start: 0, end: clause.length }], 0));
    const part = compose(clause, [run(projects, kept)]);
    if (kept.ask === "count" && part.evidence.length) {
      return { ...part, visual: "list" as const, cardTitle: "Records", list: part.evidence, evidence: [], more: Math.max(0, part.evidence.length - 10) };
    }
    return part;
  });
  return joinAnswers(question, parts);
}

function planForClause(clause: string, given: Plan | undefined): Plan {
  const text = clause.toLowerCase();
  const ask = /\bhow many\b|\bhow much\b|\bcount\b/.test(text) ? "count" : /\b(show|list|see the records|which records)\b/.test(text) ? "list" : given?.ask === "list" || given?.ask === "count" || given?.ask === "group" ? given.ask : "count";
  const source = /\bcxalloy\b/.test(text) ? "cxalloy-issues" : /\bacc\b/.test(text) ? "acc-issues" : /\bpunch\b/.test(text) ? "procore-punch" : /\brfis?\b/.test(text) ? "procore-rfi" : /\bissues?\b/.test(text) ? "issues" : given?.source ?? "";
  const meaning = /\bclosed\b/.test(text) && !/\bopen\b/.test(text) ? "closed" : /\bdraft\b/.test(text) ? "draft" : /\b(open|outstanding|still open)\b/.test(text) ? "open" : given?.meaning ?? "any";
  return {
    text: clause,
    ask,
    meaning,
    overdue: given?.overdue === true,
    olderThanDays: given?.olderThanDays ?? null,
    limit: given?.limit ?? null,
    sort: given?.sort ?? "count",
    source,
    place: given?.place && text.includes(given.place.toLowerCase()) ? given.place : "",
    trade: given?.trade && text.includes(given.trade.toLowerCase()) ? given.trade : "",
    company: given?.company && text.includes(given.company.toLowerCase()) ? given.company : "",
    project: given?.project && text.includes(given.project.toLowerCase()) ? given.project : "",
    groupBy: given?.groupBy ?? "",
    missing: "",
  };
}

function joinAnswers(question: string, parts: Answer[]): Answer {
  const ranked = parts.find((part) => part.visual === "rank" || part.rank.length > 0);
  const listed = parts.find((part) => part.visual === "list" || part.list.length > 0);
  const counted = parts.find((part) => (part.list.length > 0 || part.evidence.length > 0) && part.visual !== "rank");
  const list = listed?.list.length ? listed.list : counted?.list.length ? counted.list : counted?.evidence ?? [];
  const sourceLine = [...new Set(parts.map((part) => part.sourceLine).filter(Boolean))].join(" · ");
  const lead = ranked?.lead || parts.map((part) => part.lead).find(Boolean) || parts.flatMap((part) => part.gaps)[0] || "";
  const restBits: string[] = [];
  if (ranked?.rest) restBits.push(ranked.rest);
  for (const part of parts) {
    if (part === ranked) continue;
    if (part.lead && part.lead !== lead) restBits.push(part.lead);
    if (part.rest) restBits.push(part.rest);
    restBits.push(...part.gaps.filter((gap) => gap !== lead));
  }
  if (ranked && counted) {
    const rankName = ranked.rank[0]?.label;
    const punchCount = counted.evidence.length || counted.list.length;
    if (rankName && punchCount) {
      restBits.push(`Those two pictures sit side by side: ${rankName} is the furthest progress lag, and ${punchCount} punch ${punchCount === 1 ? "item is" : "items are"} still open.`);
    }
  }
  return {
    question,
    lead,
    rest: restBits.join(" "),
    scopes: [...new Set(parts.flatMap((part) => part.scopes))],
    asOf: parts.map((part) => part.asOf).find(Boolean) ?? "",
    sourceLine,
    visual: ranked ? "rank" : list.length ? "list" : "none",
    cardTitle: ranked?.cardTitle ?? listed?.cardTitle ?? "",
    list,
    evidence: list.length ? [] : parts.flatMap((part) => part.evidence),
    more: Math.max(0, list.length - 10),
    rank: ranked?.rank ?? [],
    line: [],
    callout: parts.map((part) => part.callout).find(Boolean) ?? "",
    gaps: [],
    followups: [],
  };
}

export function usesLocalAnswer(question: string) {
  return !needsPlanner(question);
}

function keepAskedScope(projects: Project[], question: string, plan: Plan, plans: Plan[], spans: { start: number; end: number }[], index: number): Plan {
  const next = { ...plan, places: [...(plan.places ?? [])] };
  if (next.ask === "missing" && ordinaryWord(next.missing)) {
    next.ask = "count";
    next.missing = "";
  }
  const whole = folded(question);
  const span = spans[index] ?? { start: 0, end: whole.length };
  const oneAsk = splitClauses(question).length === 1;
  const piece = oneAsk || plans.length === 1 ? whole : whole.slice(span.start, span.end) || folded(plan.text) || whole;
  const places = namedPlacesIn(piece, projects);
  if (places.length) {
    next.places = places;
    next.place = places[0] ?? "";
  }
  if (!/\boverdue\b/.test(piece) && !/\boverdue\b/.test(whole)) next.overdue = false;
  else if (/\boverdue\b/.test(piece) || (oneAsk && /\boverdue\b/.test(whole))) next.overdue = true;
  const asked = askedMeaning(piece) || (oneAsk ? askedMeaning(whole) : "");
  if (asked) next.meaning = asked;
  const trade = namedTradeIn(piece, projects);
  if (trade && (next.source === "doxel-progress" || next.source === "p6-schedule" || /\btrade\b/.test(piece))) next.trade = trade;
  else if (trade && next.trade) next.trade = trade;
  return next;
}

export function ordinaryWord(label: string) {
  return /^(should|these|those|that|them|this|here|they|it|ones|there|closed|closed ones|open ones|another|other|other trades|end date|end dates|finish|finish date|finish dates|trade|trades)$/i.test(label.trim());
}

function namedPlacesIn(text: string, projects: Project[]) {
  const names = [...new Set(projects.flatMap((project) => project.locations.map((place) => place.name)).filter(Boolean))];
  return names
    .sort((a, b) => b.length - a.length)
    .filter((name) => new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text));
}

function namedTradeIn(text: string, projects: Project[]) {
  const names = [...new Set(projects.flatMap((project) => project.trades).filter(Boolean))];
  return names.sort((a, b) => b.length - a.length).find((name) => new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) ?? "";
}

function keepNamed(question: string, plan: Plan, plans: Plan[], spans: { start: number; end: number }[], index: number): Plan {
  const next = { ...plan };
  const whole = folded(question);
  const span = spans[index] ?? { start: 0, end: whole.length };
  const piece = whole.slice(span.start, span.end);
  const complete = namedSources(question).length > 0 && !plan.turn;
  for (const key of ["place", "trade", "company", "project"] as const) {
    const name = folded(next[key]);
    if (!name) continue;
    if (plans.length === 1 && !complete) continue;
    if (plans.length === 1 && complete && whole.includes(name)) continue;
    if (plans.length === 1 && complete && !whole.includes(name)) {
      next[key] = "";
      if (key === "place") next.places = [];
      continue;
    }
    const namedHere = piece.includes(name) || folded(plan.text).includes(name);
    if (!namedHere) next[key] = "";
  }
  const words = plans.length === 1 ? whole : piece || folded(plan.text) || whole;
  const asked = askedKind(words);
  if (asked && (next.ask === "count" || next.ask === "list")) next.ask = asked;
  const meaning = askedMeaning(words);
  if (meaning) next.meaning = meaning;
  if (/\bcxalloy\b/.test(words)) next.source = "cxalloy-issues";
  else if (/\bacc\b/.test(words)) next.source = "acc-issues";
  else if (/\bpunch\b/.test(words)) next.source = "procore-punch";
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
    const next = whole.slice(match.index + match[0].length);
    if (/[,;]/.test(match[0]) || /^(how many|how much|what|which|who|whom|when|where|why|show|list|are there|is there|tell me|give me|count|open|every|all)\b/.test(next)) {
      cuts.push(match.index + match[0].length);
    }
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

function placesMatch(projects: Project[], fact: Fact, asked: string[]) {
  if (asked.length <= 1) return asked.every((place) => placeFits(projects, fact, place));
  if (nestedPlacePath(projects, asked)) return asked.every((place) => placeFits(projects, fact, place));
  return asked.some((place) => placeFits(projects, fact, place));
}

function nestedPlacePath(projects: Project[], asked: string[]) {
  const wants = asked.map((name) => folded(name)).filter(Boolean);
  if (wants.length < 2) return false;
  return projects.some((project) =>
    project.locations.some((node) => {
      const path = placePathNames(project.locations, node.id);
      return wants.every((want) => path.includes(want));
    }),
  );
}

function placePathNames(locations: Project["locations"], id: string) {
  const byId = new Map(locations.map((place) => [place.id, place]));
  const names: string[] = [];
  const seen = new Set<string>();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    names.push(folded(current.name));
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return names;
}

function placeFits(projects: Project[], fact: Fact, asked: string) {
  const want = folded(asked);
  if (!want) return true;
  if (locationUnconfirmed(fact.locationRaw)) return false;
  if (folded(fact.place) === want) return true;
  const segments = fact.place.split(" · ").map((part) => folded(part));
  if (segments.includes(want)) return true;
  if (folded(fact.locationRaw).split(/ \/ |>|·/).map((part) => folded(part)).includes(want)) return true;
  for (const project of projects) {
    if (project.id !== fact.projectId) continue;
    const nodes = project.locations.filter((place) => folded(place.name) === want);
    if (nodes.some((node) => fact.placeId === node.id || underPlace(project.locations, fact.placeId, node.id))) return true;
  }
  return false;
}

function underPlace(locations: Project["locations"], id: string, ancestorId: string) {
  if (!id || !ancestorId || id === ancestorId) return false;
  const byId = new Map(locations.map((place) => [place.id, place]));
  const seen = new Set<string>();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    if (current.parentId === ancestorId) return true;
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return false;
}

function folded(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

export function slotsFromPlan(plan: Plan, answer: Answer): AnswerSlots {
  return {
    measure: plan.measure || (plan.source === "doxel-progress" ? "progress" : plan.source === "p6-schedule" ? "finish" : plan.source ? "records" : ""),
    source: plan.source,
    status: plan.meaning === "any" ? "" : plan.meaning,
    place: plan.places?.length ? plan.places.join(" · ") : plan.place,
    trade: plan.trade || (plan.grain === "one" ? answer.scopes.find((scope) => scope && scope !== "finish") || answer.rank[0]?.label || "" : ""),
    records: [...answer.list, ...answer.evidence].map((row) => row.key).filter(Boolean),
  };
}

export function withSlots(answer: Answer, slots: AnswerSlots): Answer {
  return { ...answer, slots };
}

function emptyCompute(question: string): Answer {
  return {
    question,
    lead: "",
    rest: "",
    scopes: [],
    asOf: "",
    sourceLine: "",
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
    const extra = countRest(result);
    if (extra && sentenceOk(extra, allowed)) rests.push(extra);
    if (result.aside && sentenceOk(result.aside, allowed)) gaps.push(result.aside);
    if (result.plan.ask === "trend" && result.points.length < 3) {
      const note = "There is no trend yet.";
      if (sentenceOk(note, allowed)) rests.push(note);
    }
  }
  for (const result of missing) {
    const sentence = ordinaryWord(result.plan.missing) || result.plan.missing === "source" ? "" : absentSentence(sourceFromLabel(result.plan.missing)) || `${result.plan.missing} isn't in the files.`;
    if (sentenceOk(sentence, allowed)) {
      if (leads.length === 0 && gaps.length === 0 && rests.length === 0) leads.push(sentence);
      else gaps.push(sentence);
    }
  }
  const visual = pickVisual(answered);
  const primary = answered.find((result) => result.plan.ask === visualAsk(visual)) ?? answered[0];
  const counted = answered.filter((result) => result.plan.ask === "count" || result.plan.ask === "list");
  const merged = counted.length > 1 ? uniqueFacts(counted.flatMap((result) => result.facts)) : primary?.facts ?? [];
  const rows = primary ? listRows(sortFacts(merged.length ? merged : primary.facts, primary.plan)) : [];
  const shown = visual === "list" ? rows : [];
  const rank = visual === "rank" && primary ? (primary.plan.limit ? primary.rank.slice(0, primary.plan.limit) : primary.rank) : [];
  const titles = rows.map((row) => row.title).filter(Boolean);
  const rawCallout = calloutFor(answered.flatMap((result) => result.facts));
  const callout = rawCallout && !titles.some((title) => rawCallout.includes(title)) ? rawCallout : "";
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
    more: visual === "list" ? Math.max(0, rows.length - (primary?.plan.limit ?? 10)) : 0,
    rank,
    line: visual === "line" && primary ? primary.points : [],
    callout: callout && sentenceOk(callout, allowed) ? callout : "",
    gaps: gaps.filter((gap) => sentenceOk(gap, allowed)),
    followups: [],
    slots: primary ? slotsFromPlan(primary.plan, { ...cardless(question), list: shown, evidence: visual === "list" ? [] : rows }) : undefined,
  };
  return card;
}

function cardless(question: string): Answer {
  return emptyCompute(question);
}

function uniqueFacts(facts: Fact[]) {
  const seen = new Set<string>();
  return facts.filter((fact) => {
    const key = `${fact.projectId}:${fact.datasetId}:${fact.key}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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
  const asOf = exportPhrase(result);
  return `${count} ${noun(plan.source, count)} ${be(count)} ${state(plan)}${where(plan)}${asOf}.`;
}

function exportPhrase(result: PartResult) {
  const dates = [...new Set(result.files.map((file) => file.asOf).filter(Boolean))];
  if (dates.length !== 1) return "";
  const long = longDate(dates[0]);
  const short = long.replace(/, \d{4}$/, "");
  return short ? ` as of the ${short} export` : "";
}

function countRest(result: PartResult) {
  if (result.plan.ask !== "count" && result.plan.ask !== "list") return "";
  const facts = result.facts.filter((fact) => fact.title);
  if (facts.length === 1) {
    const kind = noun(result.plan.source, 1);
    return `That ${kind} is ${facts[0].title}.`;
  }
  const titles = facts.slice(0, 2).map((fact) => fact.title);
  if (titles.length === 0) return "";
  const places = [...new Set(facts.map((fact) => fact.place).filter(Boolean))];
  const placeBit = places.length === 1 ? ` in ${places[0]}` : "";
  const overdue = facts.some((fact) => fact.overdueDays !== null);
  const kind = overdue ? "overdue work" : "work";
  const list = result.plan.meaning === "closed" ? "closed list" : result.plan.meaning === "draft" ? "draft list" : "open list";
  return `The ${list} includes ${kind}${placeBit}, including ${titles.join(" and ")}.`;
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
  if (plan.ask === "missing" || plan.ask === "clarify" || plan.ask === "outside") return { plan, facts: [], files: [], aside: "", points: [], rank: [] };
  if (!plan.source) return { plan: { ...plan, ask: "missing", missing: plan.missing || "source" }, facts: [], files: [], aside: "", points: [], rank: [] };
  const files = filesUsed(projects, plan);
  if (plan.ask === "trend") {
    const points = trendPoints(projects, plan);
    const facts = filterFacts(currentFacts(projects, plan), plan, projects);
    return { plan, facts, files, aside: aside(projects, plan, facts), points, rank: [] };
  }
  const facts = filterFacts(currentFacts(projects, plan), plan, projects);
  const rank = plan.ask === "group" ? rankRows(projects, plan, facts) : [];
  return { plan, facts, files, aside: aside(projects, plan, facts), points: [], rank };
}

function filesUsed(projects: Project[], plan: Plan) {
  const files: { name: string; asOf: string }[] = [];
  for (const project of projects) {
    for (const dataset of project.datasets) {
      const version = dataset.versions.find((item) => item.current);
      if (!version) continue;
      if (dataset.preset === "p6-schedule" && !asksSchedule(plan)) continue;
      if (!presetMatches(dataset.preset, plan.source)) continue;
      files.push({ name: dataset.name || sourceLabel(plan.source), asOf: version.exportDate });
    }
  }
  return files;
}

function presetMatches(preset: PresetId | "", source: Plan["source"]) {
  if (!source) return false;
  if (source === "issues") return preset === "acc-issues" || preset === "cxalloy-issues";
  return preset === source;
}

function aside(projects: Project[], plan: Plan, matched: Fact[]) {
  const pool = filterFacts(currentFacts(projects, plan), { ...plan, overdue: false, olderThanDays: null }, projects);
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

function filterFacts(facts: Fact[], plan: Plan, projects: Project[] = []) {
  return facts.filter((fact) => {
    if (plan.project && fact.projectName.toLowerCase() !== plan.project.toLowerCase()) return false;
    if (plan.source === "issues" && fact.preset !== "acc-issues" && fact.preset !== "cxalloy-issues") return false;
    if (plan.source && plan.source !== "issues" && fact.preset !== plan.source) return false;
    if (plan.meaning !== "any" && fact.meaning !== plan.meaning) return false;
    const places = plan.places?.length ? plan.places : plan.place ? [plan.place] : [];
    if (places.length && !placesMatch(projects, fact, places)) return false;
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
        if (dataset.preset === "p6-schedule" && !asksSchedule(plan)) continue;
        const facts = filterFacts(versionFacts(project, dataset, version.exportDate, version.records), plan, projects);
        dates.set(version.exportDate, (dates.get(version.exportDate) ?? 0) + facts.length);
      }
    }
  }
  return [...dates.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, count]) => ({ date, count }));
}

function rankRows(projects: Project[], plan: Plan, matched: Fact[]): RankRow[] {
  const wider = filterFacts(currentFacts(projects, plan), { ...plan, meaning: "any", overdue: false, olderThanDays: null }, projects);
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

function asksSchedule(plan: Plan) {
  if (plan.source === "p6-schedule") return true;
  return /\b(p6|primavera|schedule|critical path|finish dates?)\b/.test(folded(plan.text));
}

function currentFacts(projects: Project[], plan: Plan) {
  const facts: Fact[] = [];
  for (const project of projects) {
    for (const dataset of project.datasets) {
      const version = dataset.versions.find((item) => item.current);
      if (!version) continue;
      if (dataset.preset === "p6-schedule" && !asksSchedule(plan)) continue;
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
    placeId: record.placeId ?? "",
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
  if (source === "cxalloy-issues") return count === 1 ? "CxAlloy issue" : "CxAlloy issues";
  if (source === "acc-issues") return count === 1 ? "ACC issue" : "ACC issues";
  if (source === "issues") return count === 1 ? "issue" : "issues";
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
  const bits = [...(plan.places?.length ? plan.places : plan.place ? [plan.place] : []), plan.trade, plan.company, plan.project].filter(Boolean);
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

function sourceFromLabel(label: string): Plan["source"] {
  if (label === "CxAlloy issues") return "cxalloy-issues";
  if (label === "ACC issues") return "acc-issues";
  if (label === "Procore RFIs") return "procore-rfi";
  if (label === "Procore punch") return "procore-punch";
  return "";
}

function sourceLabel(source: Plan["source"]) {
  if (source === "procore-rfi") return "Procore RFIs";
  if (source === "procore-punch") return "Procore punch";
  if (source === "acc-issues") return "ACC issues";
  if (source === "cxalloy-issues") return "CxAlloy issues";
  if (source === "doxel-progress") return "Doxel progress";
  if (source === "p6-schedule") return "Primavera P6";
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
    for (const file of result.files) {
      const dated = longDate(file.asOf).match(/\d+/g)?.map((item) => Number(item)) ?? [];
      numbers.push(...dated);
    }
    const asideNumbers = result.aside.match(/\d+/g)?.map((item) => Number(item)) ?? [];
    numbers.push(...asideNumbers);
  }
  return numbers;
}
