import { longDate, onCriticalPath } from "./import";
import type { Answer, Plan, RankRow } from "./answer";
import type { Dataset, ImportRecord, ImportVersion, Project } from "./types";

type CaptureRow = {
  project: Project;
  dataset: Dataset;
  version: ImportVersion;
  record: ImportRecord;
};

type Grain = "trade" | "place" | "category" | "project";

type RankMode = "behind" | "ahead" | "close" | "percent";

type ProgressAsk = {
  grain: Grain | "";
  mode: RankMode;
  rank: boolean;
  compare: boolean;
  listBehind: boolean;
  listAhead: boolean;
  countBehind: boolean;
  countAhead: boolean;
  namedTrades: string[];
  namedPlaces: string[];
  namedCategories: string[];
  namedProjects: string[];
  limit: number | null;
};

export function asksProgress(question: string) {
  const text = folded(question);
  if (asksUnavailable(text) || asksPunchRank(text)) return false;
  if (/\bcritical path\b/.test(text) && !hasProgressWords(text)) return false;
  return hasProgressWords(text);
}

export function asksUnavailable(question: string) {
  const text = folded(question);
  if (/\bcompan(y|ies)\b/.test(text) && /\b(behind|ahead|rank|progress|furthest|worst|lagging)\b/.test(text)) return true;
  if (/\b(who is holding|what is holding|holding us up|holding the job)\b/.test(text)) return true;
  if (/\b(recovered the most|catch up|caught up|dropped the most|since last week|progress since)\b/.test(text)) return true;
  if (/\b(slipped activit|ppc|commissioning|risk building)\b/.test(text)) return true;
  return false;
}

export function splitClauses(question: string) {
  const text = question.replace(/\s+/g, " ").trim();
  const parts: string[] = [];
  const split = /\s*,\s*and\s+|\s+and\s+|\s*,\s*plus\s+|\s+plus\s+|;\s+/gi;
  let start = 0;
  let match = split.exec(text);
  while (match) {
    const next = text.slice(match.index + match[0].length);
    if (clauseBreak(match[0], next)) {
      const piece = text.slice(start, match.index).trim();
      if (piece) parts.push(piece);
      start = match.index + match[0].length;
    }
    match = split.exec(text);
  }
  const last = text.slice(start).trim();
  if (last) parts.push(last);
  return parts.length ? parts : [text];
}

function clauseBreak(separator: string, next: string) {
  if (/[,;]/.test(separator)) return true;
  return /^(how many|how much|what|which|who|whom|when|where|why|show|list|are there|is there|tell me|give me|count|open|every|all)\b/i.test(next.trim());
}

export function asksFinish(question: string) {
  const text = folded(question);
  return /\bfinish dates?\b/.test(text)
    || /\bend dates?\b/.test(text)
    || /\bscheduled finish\b/.test(text)
    || /\bproject finish\b/.test(text)
    || /\bwhen does the project finish\b/.test(text)
    || /\bwhen do they finish\b/.test(text)
    || /\bwhen (?:does|do|will)\b.+\bfinish\b/.test(text);
}

export function clauseKind(clause: string): "progress" | "critical" | "unavailable" | "punch" | "rfi" | "issues" | "finish" | "risk" | "other" {
  const text = folded(clause);
  if (/\bcritical path\b/.test(text) && /\b(at risk|being delayed|risk of delay|delayed)\b/.test(text)) return "risk";
  if (/\b(at risk of being delayed|at risk of delay)\b/.test(text) && /\bactivit/.test(text)) return "risk";
  if (/\bcritical path\b/.test(text)) return "critical";
  if (asksUnavailable(text)) return "unavailable";
  if (asksFinish(text)) return "finish";
  if (asksProgress(clause)) return "progress";
  if (/\bpunch\b/.test(text)) return "punch";
  if (/\brfis?\b/.test(text)) return "rfi";
  if (/\bissues?\b/.test(text)) return "issues";
  return "other";
}

export function needsPlanner(question: string) {
  const clauses = splitClauses(question);
  if (clauses.length === 1) {
    const kind = clauseKind(clauses[0]);
    return kind === "punch" || kind === "rfi" || kind === "issues" || kind === "other";
  }
  return clauses.some((clause) => {
    const kind = clauseKind(clause);
    return kind === "punch" || kind === "rfi" || kind === "issues" || kind === "other";
  });
}

export function measureAnswer(projects: Project[], question: string, plan: Plan): Answer | null {
  if (plan.measure === "critical") {
    if (plan.ask === "list" && /\brisk|delay/.test(question.toLowerCase())) return withSlots(projects, riskAnswer(projects, question), plan);
    return withSlots(projects, criticalAnswer(projects, question), plan);
  }
  if (plan.measure === "finish") return withSlots(projects, finishFromPlan(projects, question, plan), plan);
  if (plan.measure === "progress") return withSlots(projects, progressFromPlan(projects, question, plan), plan);
  return null;
}

function withSlots(projects: Project[], answer: Answer, plan: Plan): Answer {
  return {
    ...answer,
    slots: {
      measure: plan.measure || "",
      source: plan.source || (plan.measure === "progress" ? "doxel-progress" : plan.measure === "finish" || plan.measure === "critical" ? "p6-schedule" : ""),
      status: plan.meaning === "any" ? "" : plan.meaning,
      place: plan.places?.length ? plan.places.join(" · ") : plan.place,
      trade: answeredTrade(projects, answer, plan),
      records: [...answer.list, ...answer.evidence].map((row) => row.key).filter(Boolean),
    },
  };
}

function answeredTrade(projects: Project[], answer: Answer, plan: Plan) {
  if (plan.grain === "others" || plan.grain === "project") return "";
  const named = jobTrade(plan.trade, projects);
  if (named) return named;
  const kept = jobTrade(answer.slots?.trade ?? "", projects);
  if (kept) return kept;
  if (plan.grain === "one") return jobTrade(answer.rank[0]?.label ?? "", projects);
  return "";
}

function jobTrade(name: string, projects: Project[]) {
  const want = name.replace(/\s+/g, " ").trim().toLowerCase();
  if (!want) return "";
  const names = [...new Set(projects.flatMap((project) => [
    ...project.trades,
    ...project.datasets.flatMap((dataset) => dataset.versions.flatMap((version) => version.records.flatMap((record) => [record.trade || "", record.tradeRaw || ""]))),
  ]).filter((trade) => trade && trade.toLowerCase() !== "overall"))];
  return names.find((trade) => trade.replace(/\s+/g, " ").trim().toLowerCase() === want) ?? "";
}

function finishFromPlan(projects: Project[], question: string, plan: Plan): Answer {
  if (plan.grain === "others") return finishAnswer(projects, question, "", plan.excludeTrade || plan.trade, "others");
  if (plan.grain === "one") return finishAnswer(projects, question, plan.trade, plan.excludeTrade, "one");
  return finishAnswer(projects, question, plan.trade, plan.excludeTrade, "");
}

function progressFromPlan(projects: Project[], question: string, plan: Plan): Answer {
  const captures = latestCaptures(projects);
  if (captures.length === 0) return progressCard(question, "Progress vs plan is not in the files.", "", "");
  const ask = readAsk(question, captures, projects);
  if (plan.trade) ask.namedTrades = [plan.trade];
  if (plan.place) ask.namedPlaces = [plan.place];
  if (plan.places?.length) ask.namedPlaces = plan.places;
  if (plan.grain === "trade" || plan.grain === "place" || plan.grain === "category" || plan.grain === "project") {
    ask.grain = plan.grain;
    ask.rank = true;
  }
  if (plan.groupBy === "trade" || plan.groupBy === "place" || plan.groupBy === "project") {
    ask.grain = plan.groupBy;
    ask.rank = true;
  }
  if (ask.compare || ask.namedTrades.length > 1 || ask.namedPlaces.length > 1) return compareAnswer(question, captures, ask);
  if (ask.rank || ask.listBehind || ask.listAhead || ask.countBehind || ask.countAhead) return rankAnswer(question, captures, ask);
  return findingAnswer(question, captures, ask);
}

export function localAnswer(projects: Project[], question: string): Answer | null {
  const asked = question.trim();
  const clauses = splitClauses(asked);
  if (clauses.some((clause) => {
    const kind = clauseKind(clause);
    return kind === "punch" || kind === "rfi" || kind === "issues" || kind === "other";
  })) {
    return clauses.length === 1 ? oneClause(projects, asked, asked) : null;
  }
  if (clauses.length === 1) return oneClause(projects, asked, asked);
  const ranked = clauses.map((clause) => (clauseKind(clause) === "progress" ? oneClause(projects, asked, clause) : null)).find((part) => part?.rank[0] && /trade/i.test(part.cardTitle));
  const keptTrade = ranked?.rank[0]?.label ?? "";
  const parts = clauses.map((clause) => oneClause(projects, asked, clause, keptTrade) ?? gapCard(asked, clauseGap(clause)));
  return mergeAnswers(asked, parts);
}

function oneClause(projects: Project[], question: string, clause: string, keptTrade = ""): Answer | null {
  const kind = clauseKind(clause);
  if (kind === "risk") return riskAnswer(projects, question);
  if (kind === "critical") return criticalAnswer(projects, question);
  if (kind === "unavailable") return progressCard(question, "That part is not available.", "", "");
  if (kind === "finish") return finishAnswer(projects, question, keptTrade);
  if (kind === "progress") return progressAnswer(projects, question, clause);
  return null;
}

function progressAnswer(projects: Project[], question: string, clause: string): Answer {
  const captures = latestCaptures(projects);
  if (captures.length === 0) return progressCard(question, "Progress vs plan is not in the files.", "", "");
  const dates = [...new Set(captures.map((row) => row.record.reportDate || "").filter(Boolean))].sort();
  if (/\btrend\b/i.test(clause) && dates.length < 3) {
    return withSource(progressCard(question, "There is no trend yet.", dates.at(-1) ?? "", sourceName(captures)), captures);
  }
  const ask = readAsk(clause, captures, projects);
  if (ask.compare || ask.namedTrades.length > 1 || ask.namedPlaces.length > 1) return compareAnswer(question, captures, ask);
  if (ask.rank || ask.listBehind || ask.listAhead || ask.countBehind || ask.countAhead) return rankAnswer(question, captures, ask);
  return findingAnswer(question, captures, ask);
}

function findingAnswer(question: string, captures: CaptureRow[], ask: ProgressAsk): Answer {
  const trade = ask.namedTrades[0] ?? "";
  const place = ask.namedPlaces[0] ?? "";
  const category = ask.namedCategories[0] ?? "";
  const projectName = ask.namedProjects[0] ?? "";
  const scoped = projectName ? captures.filter((row) => row.project.name.toLowerCase() === projectName.toLowerCase()) : captures;
  if (place) {
    const placed = scoped.filter((row) => placeRows(row.record, place, trade, category));
    if (placed.length === 0) {
      const known = scoped.some((row) => placeHit(row.record, place));
      return withSource(progressCard(question, known ? placeGap(place) : "That progress is not in the latest capture.", latestDate(scoped), sourceName(scoped)), scoped);
    }
    if (placed.length !== 1 || mixedUnits(placed.map((row) => row.record))) {
      return withSource(progressCard(question, placeGap(place), latestDate(scoped), sourceName(scoped)), scoped);
    }
    return withSource(progressLead(question, placed[0].record, trade, category, place, latestDate(scoped), sourceName(scoped)), scoped);
  }
  if (ask.grain === "project" || (scoped.length && new Set(scoped.map((row) => row.project.id)).size > 1 && !trade && !category)) {
    const overalls = projectOveralls(scoped);
    if (overalls.length === 1) {
      return withSource(progressLead(question, overalls[0].record, "", "", "", latestDate(scoped), sourceName(scoped)), scoped);
    }
    if (overalls.length > 1) {
      const sentences = overalls.map((row) => progressLead(question, row.record, "", "", "", row.record.reportDate || "", row.dataset.name).lead.replace(/^Overall progress/, `${row.project.name} progress`));
      const card = progressCard(question, sentences[0] ?? "", latestDate(scoped), sourceName(scoped));
      card.rest = sentences.slice(1).join(" ");
      return withSource(card, scoped);
    }
  }
  const grain = scoped.filter((row) => sameGrain(row.record, trade, ""));
  const categoryGrain = category ? scoped.filter((row) => categoryGrainRow(row.record, trade, category)) : grain;
  const rows = category ? categoryGrain : grain;
  if (rows.length !== 1) {
    return withSource(progressCard(question, "That progress is not in the latest capture.", latestDate(scoped), sourceName(scoped)), scoped);
  }
  return withSource(progressLead(question, rows[0].record, trade, category, "", latestDate(scoped), sourceName(scoped)), scoped);
}

function compareAnswer(question: string, captures: CaptureRow[], ask: ProgressAsk): Answer {
  const names = ask.namedTrades.length > 0 && (ask.compare || ask.namedTrades.length > 1) ? ask.namedTrades : ask.namedPlaces.length > 1 ? ask.namedPlaces : [];
  if (names.length === 0) {
    return rankAnswer(question, captures, { ...ask, rank: true, grain: ask.namedPlaces.length ? "place" : "trade" });
  }
  const sentences: string[] = [];
  const rank: RankRow[] = [];
  for (const name of names) {
    const next = { ...ask, namedTrades: ask.namedTrades.includes(name) ? [name] : [], namedPlaces: ask.namedPlaces.includes(name) ? [name] : [], compare: false, rank: false };
    const found = findingAnswer(question, captures, next);
    if (found.lead) sentences.push(found.lead);
    const row = rowForName(captures, ask, name);
    if (row) rank.push(row);
  }
  if (sentences.length === 0) {
    return withSource(progressCard(question, "That progress is not in the latest capture.", latestDate(captures), sourceName(captures)), captures);
  }
  const card = progressCard(question, sentences[0], latestDate(captures), sourceName(captures));
  card.rest = sentences.slice(1).join(" ");
  if (rank.length) {
    card.visual = "rank";
    card.cardTitle = ask.namedPlaces.length > 1 ? "Places compared" : "Trades compared";
    card.rank = rank;
  }
  return withSource(card, captures);
}

function rankAnswer(question: string, captures: CaptureRow[], ask: ProgressAsk): Answer {
  const grain = ask.grain || namedCountGrain(folded(question)) || (ask.namedPlaces[0] && !ask.namedTrades[0] ? "trade" : ask.namedTrades[0] && !ask.namedPlaces[0] ? "place" : "trade");
  const place = ask.namedPlaces[0] ?? "";
  const trade = ask.namedTrades[0] ?? "";
  const category = ask.namedCategories[0] ?? "";
  const kind = placeKind(question);
  let rows = rankRowsFor(captures, grain, { place, trade, category, projects: ask.namedProjects, placeKind: kind });
  if (place && rows.length === 0) {
    const known = captures.some((row) => placeHit(row.record, place));
    return withSource(progressCard(question, known ? placeGap(place) : "That progress is not in the latest capture.", latestDate(captures), sourceName(captures)), captures);
  }
  if (rows.length === 0) {
    const label = grainGroup(grain, kind, question);
    return withSource(progressCard(question, `This capture has no single progress total for ${label}.`, latestDate(captures), sourceName(captures)), captures);
  }
  if (ask.mode !== "percent" && rows.every((row) => row.days === null || row.days === undefined)) {
    return withSource(progressCard(question, "The schedule comparison is not available.", latestDate(captures), sourceName(captures)), captures);
  }
  if (ask.listBehind || ask.countBehind) rows = rows.filter((row) => (row.days ?? 0) < 0);
  if (ask.listAhead || ask.countAhead) rows = rows.filter((row) => (row.days ?? 0) > 0);
  const sorted = sortRows(rows, ask.mode);
  const limited = ask.limit ? sorted.slice(0, ask.limit) : sorted;
  const noun = grainNoun(grain, sorted.length, kind, question);
  if ((ask.listBehind || ask.countBehind) && sorted.length === 0) {
    return withSource(progressCard(question, `No ${grainNoun(grain, 0, kind, question)} are behind.`, latestDate(captures), sourceName(captures)), captures);
  }
  if ((ask.listAhead || ask.countAhead) && sorted.length === 0) {
    return withSource(progressCard(question, `No ${grainNoun(grain, 0, kind, question)} are ahead.`, latestDate(captures), sourceName(captures)), captures);
  }
  const lead = rankLead(ask, grain, sorted, noun);
  const card = progressCard(question, lead, latestDate(captures), sourceName(captures));
  card.rest = rankRest(ask, sorted, latestDate(captures));
  card.visual = "rank";
  card.cardTitle = rankTitle(ask, grain, kind, question);
  card.rank = limited;
  return withSource(card, captures);
}

function rankLead(ask: ProgressAsk, grain: Grain, rows: RankRow[], noun: string) {
  if (ask.countBehind) return `${rows.length} ${noun} ${rows.length === 1 ? "is" : "are"} behind.`;
  if (ask.countAhead) return `${rows.length} ${noun} ${rows.length === 1 ? "is" : "are"} ahead.`;
  if (ask.listBehind) return `${rows.length} ${noun} ${rows.length === 1 ? "is" : "are"} behind.`;
  if (ask.listAhead) return `${rows.length} ${noun} ${rows.length === 1 ? "is" : "are"} ahead.`;
  const top = rows[0];
  if (!top) return `This capture has no single progress total for the ${noun}.`;
  if (ask.mode === "percent") {
    const tied = rows.filter((row) => row.percent === top.percent);
    if (tied.length > 1) return `${joinNames(tied.map((row) => row.label))} are tied at ${pctPoints(top.percent ?? 0)} installed.`;
    return `${top.label} is ${pctPoints(top.percent ?? 0)} installed.`;
  }
  const tied = rows.filter((row) => row.days === top.days);
  const days = top.days ?? 0;
  const phrase = daysPhrase(days);
  const title = ask.mode === "ahead" ? "furthest ahead" : ask.mode === "close" ? "closest to plan" : "furthest behind";
  if (tied.length > 1) return `${joinNames(tied.map((row) => row.label))} are tied for ${title}, ${phrase}.`;
  const installed = top.percent === null || top.percent === undefined ? "" : `, with ${pctPoints(top.percent)} installed`;
  if (ask.namedTrades[0] && grain === "place") return `${ask.namedTrades[0]} is ${title} in ${top.label}, ${phrase}${installed}.`;
  return `${top.label} is ${title}, ${phrase}${installed}.`;
}

function rankRest(ask: ProgressAsk, rows: RankRow[], latest: string) {
  if (ask.countBehind || ask.countAhead || ask.listBehind || ask.listAhead || ask.mode === "percent") return "";
  const bits: string[] = [];
  const next = rows[1];
  if (next && next.days !== null && next.days !== undefined) {
    let sentence = `${next.label} is next at ${daysPhrase(next.days)}`;
    if (next.percent !== null && next.percent !== undefined) sentence += ` and ${pctPoints(next.percent)} installed`;
    if (rows[0]) sentence += `, so the gap is not only ${rows[0].label}`;
    bits.push(`${sentence}.`);
  }
  const closer = rows.slice(2, 5).filter((row) => row.days !== null && row.days !== undefined);
  if (closer.length > 0) {
    const days = closer.map((row) => Math.abs(row.days ?? 0));
    const low = Math.min(...days);
    const high = Math.max(...days);
    const span = low === high ? `${low} days behind` : `between ${low} and ${high} days behind`;
    bits.push(`${joinNames(closer.map((row) => row.label))} are closer to plan, ${span}.`);
  }
  if (latest) bits.push(`These figures are from the ${longDate(latest).replace(/, \d{4}$/, "")} capture.`);
  return bits.join(" ");
}

function rankTitle(ask: ProgressAsk, grain: Grain, kind: "floor" | "zone" | "place", question: string) {
  const noun = grainNoun(grain, 1, kind, question);
  if (ask.mode === "percent") return `By ${noun}, least complete first`;
  if (ask.mode === "ahead") return `By ${noun}, furthest ahead first`;
  if (ask.mode === "close") return `By ${noun}, closest to plan first`;
  return `By ${noun}, furthest behind first`;
}

function readAsk(clause: string, captures: CaptureRow[], projects: Project[]): ProgressAsk {
  const text = folded(clause);
  const tradeNames = captures.flatMap((row) => [row.record.tradeRaw || "", row.record.trade || ""]).filter((name) => name && name.toLowerCase() !== "overall");
  const trades = namedTrades(clause, tradeNames);
  const places = namedAll(clause, captures.flatMap((row) => [row.record.floorRaw || "", row.record.zoneRaw || ""]).filter((place) => place && !rollupPlace(place)));
  const categories = namedAll(clause, captures.map((row) => row.record.category || "").filter((category) => category && category.toLowerCase() !== "all"));
  const projectNames = namedAll(clause, projects.map((project) => project.name));
  const grain = askedGrain(text) || namedCountGrain(text);
  const mode = askedMode(text);
  const compare = (/\b(versus|compare)\b/.test(text) || (/\bvs\b/.test(text) && !/\bvs\.? plan\b/.test(text))) || trades.length > 1 || places.length > 1;
  const listBehind = /\b(which|show|list)\b/.test(text) && /\b(trades|places|floors|areas|projects|categories)\b/.test(text) && /\bbehind\b/.test(text) && !/\b(furthest|most|worst|least)\b/.test(text);
  const listAhead = /\b(which|show|list)\b/.test(text) && /\b(trades|places|floors|areas|projects|categories)\b/.test(text) && /\bahead\b/.test(text) && !/\bfurthest\b/.test(text);
  const countBehind = /\b(trades|places|floors|areas|projects|categories)\b/.test(text) && /\bbehind\b/.test(text) && !/\b(furthest|most behind|which)\b/.test(text) && trades.length === 0;
  const countAhead = /\b(trades|places|floors|areas|projects|categories)\b/.test(text) && /\bahead\b/.test(text) && !/\b(furthest|which)\b/.test(text) && trades.length === 0;
  const rank =
    /\b(rank|furthest|most behind|least progress|closest to plan|lagging|slipping|worst|progress by|percent complete by|days behind by|top \d+)\b/.test(text) ||
    (/\bwhich\b/.test(text) && /\b(trade|area|floor|hall|level|zone|building|category|project)\b/.test(text) && /\b(behind|ahead|progress)\b/.test(text)) ||
    /\bwhere is\b/.test(text) ||
    (/\bby\b/.test(text) && /\b(trade|floor|area|hall|level|zone|building|category|project)s?\b/.test(text));
  return {
    grain: grain || (rank && !trades.length ? "trade" : ""),
    mode,
    rank: rank && !compare,
    compare,
    listBehind,
    listAhead,
    countBehind,
    countAhead,
    namedTrades: trades,
    namedPlaces: places,
    namedCategories: categories,
    namedProjects: projectNames,
    limit: askedLimit(text),
  };
}

function askedGrain(text: string): Grain | "" {
  if (/\b(which|rank|by)\b/.test(text) && /\bprojects?\b/.test(text) && !/\btrades?\b/.test(text)) return "project";
  if (/\b(which|rank|by)\b/.test(text) && /\bcategor/.test(text)) return "category";
  if (/\b(which|rank|by)\b/.test(text) && /\btrades?\b/.test(text)) return "trade";
  if (/\bprogress by trade\b|\bby trade\b|\btrades by\b|\btrades\b/.test(text)) return "trade";
  if (/\b(which|rank|by)\b/.test(text) && /\b(area|floor|hall|level|zone|building|place)s?\b/.test(text)) return "place";
  if (/\bwhat\b/.test(text) && /\barea\b/.test(text) && /\b(behind|ahead|progress)\b/.test(text)) return "place";
  if (/\bwhere is\b/.test(text)) return "place";
  if (/\bprogress by (floor|area|hall|level|zone|building)\b/.test(text)) return "place";
  return "";
}

function namedCountGrain(text: string): Grain | "" {
  if (/\bcategories\b/.test(text)) return "category";
  if (/\b(places|floors|areas)\b/.test(text)) return "place";
  if (/\btrades\b/.test(text)) return "trade";
  return "";
}

function placeKind(clause: string): "floor" | "zone" | "place" {
  const text = folded(clause);
  if (/\bzones?\b/.test(text)) return "zone";
  if (/\b(floors?|levels?)\b/.test(text)) return "floor";
  return "place";
}

function askedMode(text: string): RankMode {
  if (/\bpercent complete\b/.test(text) && !/\b(behind|ahead|least progress)\b/.test(text)) return "percent";
  if (/\bclosest to plan\b/.test(text)) return "close";
  if (/\b(furthest ahead|most ahead)\b/.test(text)) return "ahead";
  return "behind";
}

function askedLimit(text: string) {
  const match = text.match(/\btop\s+(\d+)\b/);
  return match ? Number(match[1]) : null;
}

function rankRowsFor(captures: CaptureRow[], grain: Grain, scope: { place: string; trade: string; category: string; projects: string[]; placeKind: "floor" | "zone" | "place" }): RankRow[] {
  if (grain === "project") {
    return projectOveralls(captures).map((row) => rankFrom(row.project.name, row));
  }
  const scoped = captures.filter((row) => {
    if (scope.projects.length === 1 && row.project.name.toLowerCase() !== scope.projects[0].toLowerCase()) return false;
    if (scope.trade && tradeName(row.record).toLowerCase() !== scope.trade.toLowerCase()) return false;
    if (scope.category && (row.record.category || "").toLowerCase() !== scope.category.toLowerCase()) return false;
    if (scope.place && !placeHit(row.record, scope.place)) return false;
    return true;
  });
  const multi = new Set(scoped.map((row) => row.project.id)).size > 1;
  const label = (name: string, row: CaptureRow) => (multi ? `${name} · ${row.project.name}` : name);
  if (grain === "trade") return uniqueRank(scoped.filter((row) => tradeRollup(row.record, scope.place, scope.category)), (row) => label(tradeName(row.record), row));
  if (grain === "category") return uniqueRank(scoped.filter((row) => categoryRollup(row.record, scope.place, scope.trade)), (row) => label((row.record.category || "").trim(), row));
  return uniqueRank(scoped.filter((row) => placeRollup(row.record, scope.trade, scope.category, scope.placeKind)), (row) => label(placeLabel(row.record, scope.placeKind), row));
}

function uniqueRank(rows: CaptureRow[], labelOf: (row: CaptureRow) => string) {
  const groups = new Map<string, CaptureRow[]>();
  for (const row of rows) {
    const label = labelOf(row);
    const bare = label.split(" · ")[0] ?? label;
    if (!label || bare.toLowerCase() === "overall" || rollupPlace(bare) || bare.toLowerCase() === "all") continue;
    const list = groups.get(label) ?? [];
    list.push(row);
    groups.set(label, list);
  }
  const rank: RankRow[] = [];
  for (const [label, list] of groups) {
    if (list.length !== 1 || mixedUnits(list.map((row) => row.record))) continue;
    rank.push(rankFrom(label, list[0]));
  }
  return rank;
}

function rankFrom(label: string, row: CaptureRow): RankRow {
  const installed = row.record.total ? (row.record.installed ?? 0) / row.record.total : null;
  return {
    label,
    count: row.record.aheadBehind ?? 0,
    total: 0,
    overdue: 0,
    asOf: row.record.reportDate ? longDate(row.record.reportDate) : "",
    source: row.dataset.name || "Doxel progress",
    color: "#9A9A96",
    days: row.record.aheadBehind ?? null,
    percent: installed === null ? null : Math.round(installed * 1000) / 10,
  };
}

function rowForName(captures: CaptureRow[], ask: ProgressAsk, name: string): RankRow | null {
  const trade = ask.namedTrades.includes(name) ? name : "";
  const place = ask.namedPlaces.includes(name) ? name : "";
  const rows = captures.filter((row) => (trade ? sameGrain(row.record, trade, "") : place ? placeRows(row.record, place, "", "") : false));
  if (rows.length !== 1) return null;
  return rankFrom(name, rows[0]);
}

function tradeRollup(record: ImportRecord, place: string, category: string) {
  const trade = tradeName(record);
  if (!trade || trade.toLowerCase() === "overall") return false;
  const rowCategory = (record.category || "").trim();
  if (category) {
    if (rowCategory.toLowerCase() !== category.toLowerCase()) return false;
  } else if (rowCategory.toLowerCase() !== "all") return false;
  if (!place) return rollupPlace(record.floorRaw || "") && rollupPlace(record.zoneRaw || "");
  return placeRows(record, place, trade, category || "All");
}

function categoryRollup(record: ImportRecord, place: string, trade: string) {
  const rowCategory = (record.category || "").trim();
  if (!rowCategory || rowCategory.toLowerCase() === "all") return false;
  const tradeWanted = trade || "Overall";
  if (tradeName(record).toLowerCase() !== tradeWanted.toLowerCase()) return false;
  if (!place) return rollupPlace(record.floorRaw || "") && rollupPlace(record.zoneRaw || "");
  return placeHit(record, place) && (rollupPlace(record.zoneRaw || "") || (record.zoneRaw || "").toLowerCase() === place.toLowerCase());
}

function placeRollup(record: ImportRecord, trade: string, category: string, kind: "floor" | "zone" | "place") {
  const floor = (record.floorRaw || "").trim();
  const zone = (record.zoneRaw || "").trim();
  if (kind === "zone") {
    if (rollupPlace(zone)) return false;
  } else if (kind === "floor") {
    if (rollupPlace(floor) || !rollupPlace(zone)) return false;
  } else if (rollupPlace(floor) && rollupPlace(zone)) return false;
  else if (!rollupPlace(zone) && kind === "place") {
    // Keep floor rollups when they exist; zone rows are a finer grain.
    return false;
  }
  const tradeWanted = trade || "Overall";
  if (tradeName(record).toLowerCase() !== tradeWanted.toLowerCase()) return false;
  const rowCategory = (record.category || "").trim();
  if (category) return rowCategory.toLowerCase() === category.toLowerCase();
  return rowCategory.toLowerCase() === "all";
}

function placeLabel(record: ImportRecord, kind: "floor" | "zone" | "place") {
  const zone = (record.zoneRaw || "").trim();
  const floor = (record.floorRaw || "").trim();
  if (kind === "zone") return rollupPlace(zone) ? "" : zone;
  if (!rollupPlace(floor) && rollupPlace(zone)) return floor;
  if (kind === "place" && !rollupPlace(zone)) return zone;
  return "";
}

function projectOveralls(captures: CaptureRow[]) {
  const byProject = new Map<string, CaptureRow[]>();
  for (const row of captures) {
    const list = byProject.get(row.project.id) ?? [];
    list.push(row);
    byProject.set(row.project.id, list);
  }
  const overalls: CaptureRow[] = [];
  for (const rows of byProject.values()) {
    const grain = rows.filter((row) => sameGrain(row.record, "", ""));
    if (grain.length === 1) overalls.push(grain[0]);
  }
  return overalls;
}

function latestCaptures(projects: Project[]): CaptureRow[] {
  const rows: CaptureRow[] = [];
  for (const project of projects) {
    for (const dataset of project.datasets) {
      if (dataset.preset !== "doxel-progress") continue;
      const version = dataset.versions.find((item) => item.current);
      if (!version) continue;
      const dates = [...new Set(version.records.map((record) => record.reportDate || "").filter(Boolean))].sort();
      const latest = dates.at(-1) ?? "";
      for (const record of version.records) {
        if ((record.reportDate || "") === latest) rows.push({ project, dataset, version, record });
      }
    }
  }
  return rows;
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
    lead += ` vs ${pct(planned)} planned`;
    if (days === null || days === undefined) lead += ". The schedule comparison is not available.";
    else lead += `, ${daysPhrase(days)}.`;
  }
  const card = progressCard(question, lead, latest, source);
  const bits: string[] = [];
  if (planned !== null && planned !== undefined && days !== null && days !== undefined) {
    const gap = Math.abs(Math.round(installed * 1000) / 10 - Math.round(planned * 1000) / 10);
    const lag = Math.abs(days);
    if (gap <= 15) bits.push(`Installed work is close to the planned percent, and the lag is the ${lag} ${lag === 1 ? "day" : "days"}.`);
    else bits.push(`Installed work is ${pct(installed)} vs ${pct(planned)} planned, and the lag is the ${lag} ${lag === 1 ? "day" : "days"}.`);
  }
  if (latest) bits.push(`This is the latest capture, ${longDate(latest)}.`);
  card.rest = bits.join(" ");
  return card;
}

function sortRows(rows: RankRow[], mode: RankMode) {
  const copy = [...rows];
  if (mode === "percent") return copy.sort((a, b) => (a.percent ?? 101) - (b.percent ?? 101) || a.label.localeCompare(b.label));
  if (mode === "ahead") return copy.sort((a, b) => (b.days ?? -9999) - (a.days ?? -9999) || a.label.localeCompare(b.label));
  if (mode === "close") return copy.sort((a, b) => Math.abs(a.days ?? 9999) - Math.abs(b.days ?? 9999) || a.label.localeCompare(b.label));
  return copy.sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999) || a.label.localeCompare(b.label));
}

function mergeAnswers(question: string, parts: Answer[]): Answer {
  const leads = parts.map((part) => part.lead).filter(Boolean);
  const gaps = parts.flatMap((part) => part.gaps);
  const ranked = parts.find((part) => part.visual === "rank" || part.rank.length > 0);
  const listed = parts.find((part) => part.visual === "list" || part.list.length > 0);
  const files = parts.map((part) => part.sourceLine).filter(Boolean);
  const card = progressCard(question, ranked?.lead || leads[0] || gaps[0] || "", "", "");
  const restBits = parts.flatMap((part) => [part.lead === card.lead ? "" : part.lead, part.rest, ...part.gaps.filter((gap) => gap !== card.lead)].filter(Boolean));
  const finishAnswered = parts.some((part) => /\bfinishes\b/i.test(part.lead) || /finish date/i.test(`${part.lead} ${part.rest}`) || /schedule is not in the files/i.test(`${part.lead} ${part.rest}`));
  if (/\bfinish dates?\b/i.test(question) && !finishAnswered && !restBits.some((bit) => /finish dates?|schedule is not in the files/i.test(bit))) {
    restBits.push("The schedule is not in the files.");
  }
  card.rest = restBits.join(" ");
  card.gaps = [];
  if (ranked) {
    card.visual = "rank";
    card.cardTitle = ranked.cardTitle;
    card.rank = ranked.rank;
  }
  if (listed) {
    if (!ranked) card.visual = "list";
    card.list = listed.list;
    card.more = listed.more;
    if (!ranked) card.cardTitle = listed.cardTitle;
  }
  card.sourceLine = [...new Set(files)].join(" · ");
  card.asOf = parts.map((part) => part.asOf).find(Boolean) ?? "";
  return card;
}

function withSource(answer: Answer, captures: CaptureRow[]): Answer {
  const names = [...new Set(captures.map((row) => row.dataset.name || "Doxel progress"))];
  const dates = [...new Set(captures.map((row) => row.record.reportDate || "").filter(Boolean))];
  if (names.length === 0) return answer;
  if (dates.length > 1) {
    answer.sourceLine = `${names.join(" · ")} · Each row uses its own export date`;
    answer.asOf = "Each row uses its own export date";
    return answer;
  }
  const date = dates[0] ?? "";
  answer.sourceLine = date ? `${names.join(" · ")} · ${longDate(date)} · Latest capture` : `${names.join(" · ")} · Latest capture`;
  answer.asOf = date ? longDate(date) : "";
  return answer;
}

function currentSchedules(projects: Project[]) {
  const found: { project: Project; dataset: Dataset; version: ImportVersion }[] = [];
  for (const project of projects) {
    for (const dataset of project.datasets) {
      if (dataset.preset !== "p6-schedule") continue;
      const version = dataset.versions.find((item) => item.current);
      if (version) found.push({ project, dataset, version });
    }
  }
  return found;
}

function finishAnswer(projects: Project[], question: string, keptTrade = "", excludeTrade = "", grain: "" | "one" | "others" = ""): Answer {
  const schedules = currentSchedules(projects);
  if (schedules.length === 0) {
    const card = progressCard(question, "The schedule is not in the files.", "", "");
    return card;
  }
  const asOf = scheduleDate(schedules[0].version);
  if (grain === "others" || asksOtherTradeFinishes(question)) return otherTradeFinishAnswer(question, schedules, excludeTrade || keptTrade, asOf);
  if (grain === "one") return oneOtherTradeFinish(question, schedules, excludeTrade || keptTrade, asOf);
  const trade = keptTrade || namedScheduleTrade(question, schedules);
  if (trade) {
    const dates = schedules.flatMap((item) =>
      item.version.records
        .filter((record) => tradeMatches(record.trade || record.tradeRaw, trade))
        .map((record) => record.finish || "")
        .filter(Boolean),
    ).sort();
    const latest = dates.at(-1) ?? "";
    if (!latest) {
      const card = progressCard(question, `${trade} finish date is not in the schedule.`, asOf, "Primavera P6");
      card.sourceLine = asOf ? `Primavera P6 · ${longDate(asOf)}` : "Primavera P6";
      return card;
    }
    const card = progressCard(question, `${trade} finishes ${longDate(latest)}.`, asOf, "Primavera P6");
    card.sourceLine = asOf ? `Primavera P6 · ${longDate(asOf)}` : "Primavera P6";
    card.scopes = [trade, "finish"];
    return card;
  }
  const dates = [...new Set(schedules.map((item) => scheduleFinish(item.version)).filter(Boolean))];
  if (dates.length !== 1) {
    const card = progressCard(question, "The schedule finish date is not in the files.", asOf, "Primavera P6");
    return card;
  }
  const card = progressCard(question, `The project finishes ${longDate(dates[0])}.`, asOf, "Primavera P6");
  card.sourceLine = asOf ? `Primavera P6 · ${longDate(asOf)}` : "Primavera P6";
  card.scopes = ["finish"];
  return card;
}

function asksOtherTradeFinishes(question: string) {
  const text = folded(question);
  return /\bother trades\b/.test(text) || /\btrades other than\b/.test(text) || /\bthe other trades\b/.test(text);
}

function otherTradeFinishAnswer(
  question: string,
  schedules: { project: Project; dataset: Dataset; version: ImportVersion }[],
  keptTrade: string,
  asOf: string,
): Answer {
  const skip = folded(keptTrade || excludedTrade(question, schedules));
  const latest = new Map<string, string>();
  for (const item of schedules) {
    for (const record of item.version.records) {
      const trade = (record.trade || record.tradeRaw || "").trim();
      if (!trade || trade.toLowerCase() === "overall") continue;
      if (skip && folded(trade) === skip) continue;
      const finish = record.finish || "";
      if (!finish) continue;
      const prior = latest.get(trade) ?? "";
      if (!prior || finish > prior) latest.set(trade, finish);
    }
  }
  const rows = [...latest.entries()]
    .sort((a, b) => b[1].localeCompare(a[1]) || a[0].localeCompare(b[0]))
    .map(([trade, finish]) => ({
      label: trade,
      count: 0,
      total: 0,
      overdue: 0,
      asOf: asOf ? longDate(asOf) : "",
      source: "Primavera P6",
      color: "#9A9A96",
      finish: longDate(finish),
    }));
  if (rows.length === 0) {
    const card = progressCard(question, "The other trade finish dates are not in the schedule.", asOf, "Primavera P6");
    card.sourceLine = asOf ? `Primavera P6 · ${longDate(asOf)}` : "Primavera P6";
    return card;
  }
  const first = rows[0];
  const lead = rows.length === 1
    ? `${first.label} finishes ${first.finish}.`
    : `${rows.length} other trades have a scheduled finish. ${first.label} finishes ${first.finish}.`;
  const card = progressCard(question, lead, asOf, "Primavera P6");
  card.sourceLine = asOf ? `Primavera P6 · ${longDate(asOf)}` : "Primavera P6";
  card.visual = "rank";
  card.cardTitle = "Finish dates by trade";
  card.rank = rows;
  card.scopes = ["finish"];
  return card;
}

function oneOtherTradeFinish(
  question: string,
  schedules: { project: Project; dataset: Dataset; version: ImportVersion }[],
  skipTrade: string,
  asOf: string,
): Answer {
  const listed = otherTradeFinishAnswer(question, schedules, skipTrade, asOf);
  const first = listed.rank[0];
  if (!first) return listed;
  const card = progressCard(question, `${first.label} finishes ${first.finish}.`, asOf, "Primavera P6");
  card.sourceLine = listed.sourceLine;
  card.scopes = [first.label, "finish"];
  card.slots = {
    measure: "finish",
    source: "p6-schedule",
    status: "",
    place: "",
    trade: first.label,
    records: [],
  };
  return card;
}

function excludedTrade(question: string, schedules: { project: Project; version: ImportVersion }[]) {
  const text = folded(question);
  const named = text.match(/\b(?:besides|other than|except)\s+([a-z0-9][a-z0-9 /-]*)/);
  if (!named?.[1]) return "";
  return namedScheduleTrade(named[1], schedules);
}

function namedScheduleTrade(question: string, schedules: { project: Project; version: ImportVersion }[]) {
  const text = folded(question);
  if (/\bproject finish\b/.test(text) || /\bwhen does the project finish\b/.test(text) || asksOtherTradeFinishes(question)) return "";
  const names = [...new Set(schedules.flatMap((item) => [
    ...item.project.trades,
    ...item.version.records.flatMap((record) => [record.trade || "", record.tradeRaw || ""]),
  ]).filter(Boolean))];
  return names.sort((a, b) => b.length - a.length).find((name) => new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) ?? "";
}

function tradeMatches(value: string, trade: string) {
  return folded(value) === folded(trade);
}

function riskAnswer(projects: Project[], question: string): Answer {
  const schedules = currentSchedules(projects);
  if (schedules.length === 0) {
    const card = progressCard(question, "Critical path is not available.", "", "");
    card.rest = "That comes from the schedule, and the schedule is not in the files.";
    return card;
  }
  const shown = schedules.flatMap((item) =>
    item.version.records.filter((record) => onCriticalPath(record)).map((record) => ({ item, record })),
  );
  const asOf = scheduleDate(schedules[0].version);
  const dataDate = asOf;
  const risky = shown.filter(({ record }) => activityAtRisk(record, dataDate));
  const card = progressCard(
    question,
    risky.length === 0
      ? `None of those ${shown.length} critical path ${shown.length === 1 ? "activity is" : "activities are"} at risk of delay.`
      : `${risky.length} of those ${shown.length} critical path ${shown.length === 1 ? "activity is" : "activities are"} at risk of delay.`,
    asOf,
    "Primavera P6",
  );
  card.sourceLine = asOf ? `Primavera P6 · ${longDate(asOf)}` : "Primavera P6";
  if (risky.length) {
    card.visual = "list";
    card.cardTitle = "Critical activities at risk";
    card.list = risky.map(({ item, record }) => ({
      projectId: item.project.id,
      datasetId: item.dataset.id,
      key: record.key,
      title: record.title,
      place: record.locationRaw,
      due: record.finish ? longDate(record.finish) : "",
      overdue: "",
      ball: record.companyRaw,
      status: record.statusRaw,
      source: "Primavera P6",
      color: "#9A9A96",
    }));
  }
  return card;
}

function activityAtRisk(record: ImportRecord, dataDate: string) {
  const finish = record.finish || "";
  const baseline = record.baselineFinish || "";
  if (finish && baseline && finish > baseline) return true;
  const open = record.meaning !== "closed" && record.statusRaw.trim().toLowerCase() !== "complete";
  return Boolean(open && finish && dataDate && finish < dataDate);
}

function criticalAnswer(projects: Project[], question: string): Answer {
  const schedules = currentSchedules(projects);
  if (schedules.length === 0) {
    const card = progressCard(question, "Critical path is not available.", "", "");
    card.rest = "That comes from the schedule, and the schedule is not in the files.";
    return card;
  }
  const rows = schedules.flatMap((item) =>
    item.version.records.filter((record) => onCriticalPath(record)).map((record) => ({ item, record })),
  );
  const asOf = scheduleDate(schedules[0].version);
  if (rows.length === 0) {
    const card = progressCard(question, "The schedule does not mark a critical path.", asOf, "Primavera P6");
    card.sourceLine = asOf ? `Primavera P6 · ${longDate(asOf)}` : "Primavera P6";
    return card;
  }
  const card = progressCard(
    question,
    rows.length === 1 ? "1 activity is on the critical path." : `${rows.length} activities are on the critical path.`,
    asOf,
    "Primavera P6",
  );
  card.sourceLine = asOf ? `Primavera P6 · ${longDate(asOf)}` : "Primavera P6";
  card.visual = "list";
  card.cardTitle = "Critical activities";
  card.list = rows.map(({ item, record }) => ({
    projectId: item.project.id,
    datasetId: item.dataset.id,
    key: record.key,
    title: record.title,
    place: record.locationRaw,
    due: record.finish ? longDate(record.finish) : "",
    overdue: "",
    ball: record.companyRaw,
    status: record.statusRaw,
    source: "Primavera P6",
    color: "#9A9A96",
  }));
  return card;
}

function scheduleFinish(version: ImportVersion) {
  return version.records.map((record) => record.scheduledFinish || "").find(Boolean) ?? "";
}

function scheduleDate(version: ImportVersion) {
  return version.records.map((record) => record.dataDate || "").find(Boolean) || version.exportDate;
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

function gapCard(question: string, gap: string): Answer {
  const card = progressCard(question, "", "", "");
  card.gaps = [gap];
  return card;
}

function clauseGap(clause: string) {
  const kind = clauseKind(clause);
  if (kind === "finish") return "The schedule is not in the files.";
  if (kind === "risk") return "The schedule is not in the files.";
  if (kind === "unavailable" || kind === "critical") return "That part is not available.";
  return `${clause} isn't in the data, so that part has no answer.`;
}

function hasProgressWords(text: string) {
  return /\b(progress|how far along|percent complete|ahead or behind|behind schedule|furthest behind|furthest ahead|most behind|least progress|closest to plan|lagging|slipping|days behind|days ahead|on schedule|on track|behind|ahead)\b/.test(text)
    || /\b(progress by|percent complete by|days behind by|rank(?:ed)? (?:the )?trades|rank(?:ed)? (?:the )?projects|compare trades)\b/.test(text)
    || /\bhow far (behind|ahead)\b/.test(text)
    || /\bhow many days\b/.test(text);
}

function asksPunchRank(text: string) {
  return /\bpunch\b/.test(text) && /\b(overdue|open)\b/.test(text);
}

function namedAll(question: string, names: string[]) {
  const text = question.toLowerCase();
  return [...new Set(names.filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .filter((name) => text.includes(name.toLowerCase()));
}

function namedTrades(question: string, names: string[]) {
  const exact = namedAll(question, names);
  const text = folded(question);
  const covered = exact.map((name) => name.toLowerCase());
  const words = text.split(/[^a-z0-9]+/).filter((word) => word.length >= 4 && !["progress", "behind", "ahead", "schedule", "complete", "furthest", "which", "trade", "trades", "floor", "rank", "least"].includes(word) && !covered.some((name) => name.split(/\s+/).includes(word) || name === word));
  const prefix = [...new Set(names.filter(Boolean))].filter((name) => words.some((word) => name.toLowerCase() === word || name.toLowerCase().startsWith(`${word} `)));
  return [...new Set([...exact, ...prefix])].sort((a, b) => b.length - a.length);
}

function sameGrain(record: ImportRecord, trade: string, place: string) {
  const tradeWanted = (trade || "Overall").toLowerCase();
  if (tradeName(record).toLowerCase() !== tradeWanted) return false;
  const floor = (record.floorRaw || "").trim();
  const zone = (record.zoneRaw || "").trim();
  const category = (record.category || "").trim();
  if (!place) return category.toLowerCase() === "all" && rollupPlace(floor) && rollupPlace(zone);
  if (zone.toLowerCase() === place.toLowerCase()) return category.toLowerCase() === "all" || !trade;
  if (floor.toLowerCase() === place.toLowerCase() && rollupPlace(zone)) return category.toLowerCase() === "all";
  return false;
}

function categoryGrainRow(record: ImportRecord, trade: string, category: string) {
  if (tradeName(record).toLowerCase() !== (trade || "Overall").toLowerCase()) return false;
  if ((record.category || "").toLowerCase() !== category.toLowerCase()) return false;
  return rollupPlace(record.floorRaw || "") && rollupPlace(record.zoneRaw || "");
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
  const name = tradeName(record).toLowerCase();
  if (trade && name !== trade.toLowerCase()) return false;
  const rowCategory = (record.category || "").trim();
  if (category) return rowCategory.toLowerCase() === category.toLowerCase();
  return rowCategory.toLowerCase() === "all";
}

function mixedUnits(records: ImportRecord[]) {
  return new Set(records.map((record) => (record.unit || "").trim().toLowerCase()).filter(Boolean)).size > 1;
}

function tradeName(record: ImportRecord) {
  return (record.tradeRaw || record.trade || "").trim();
}

function rollupPlace(raw: string) {
  const key = raw.trim().toLowerCase();
  return key === "" || key === "all";
}

function latestDate(captures: CaptureRow[]) {
  return [...new Set(captures.map((row) => row.record.reportDate || "").filter(Boolean))].sort().at(-1) ?? "";
}

function sourceName(captures: CaptureRow[]) {
  return captures[0]?.dataset.name ?? "Doxel progress";
}

function daysPhrase(days: number) {
  const n = Math.abs(days);
  const unit = n === 1 ? "day" : "days";
  if (days < 0) return `${n} ${unit} behind`;
  if (days > 0) return `${n} ${unit} ahead`;
  return "even with the plan";
}

function pct(value: number) {
  const rounded = Math.round(value * 1000) / 10;
  return `${rounded}%`;
}

function pctPoints(value: number) {
  return `${value}%`;
}

function grainNoun(grain: Grain, count: number, kind: "floor" | "zone" | "place" = "place", question = "") {
  const text = folded(question);
  if (grain === "place" && (kind === "floor" || /\bfloors\b/.test(text))) return count === 1 ? "floor" : "floors";
  if (grain === "place" && /\bareas\b/.test(text)) return count === 1 ? "area" : "areas";
  if (grain === "place") return count === 1 ? "place" : "places";
  if (grain === "category") return count === 1 ? "category" : "categories";
  if (grain === "project") return count === 1 ? "project" : "projects";
  return count === 1 ? "trade" : "trades";
}

function grainGroup(grain: Grain, kind: "floor" | "zone" | "place", question: string) {
  return `the ${grainNoun(grain, 2, kind, question)}`;
}

function joinNames(names: string[]) {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function folded(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}
