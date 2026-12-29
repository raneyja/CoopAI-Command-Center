import { isListFollowUp, type Answer } from "./answer";
import type { Project } from "./types";

export type ChatTurn = { question: string; answer: Answer };

export type FollowUp = {
  question: string;
  continued: boolean;
  missingPlace?: string;
  stance: "alone" | "stay" | "leave";
};

type Subject = {
  trade: string;
  places: string[];
  source: string;
  meaning: "open" | "closed" | "draft" | "";
  kind: "progress" | "records" | "critical" | "finish" | "rank" | "other";
  measure: string;
  records: string[];
  lead: string;
};

const POINTERS = /\b(these|those|them|this trade|these locations|those locations|those activities|these activities|the ones|just the ones)\b/;
const FINISH = /\b(finish dates?|scheduled finish|when does|when will|finishes)\b/;
const PROJECT_SCOPE = /\b(entire project|whole project|whole job|the project|project-wide|across the project)\b/;
const OTHER_TRADES = /\b(other trades|the other trades|trades other than)\b/;
const CORRECTION = /\b(no,? i meant|i meant|actually)\b/;
const RISK = /\b(at risk|being delayed|risk of delay|delayed)\b/;
const CHALLENGE = /\b(are you sure|you sure|is that right|that cannot be|that can't be)\b/;
const STATUS = /\b(closed|draft|overdue|open ones|closed ones)\b/;
const PROGRESS = /\b(progress|behind|ahead|percent complete|how far along|furthest)\b/;
const GRAIN = /\b(trades|places|floors|areas|categories)\b/;

export function recentChat(turns: ChatTurn[], earlier: string[] = [], last?: Answer): ChatTurn[] {
  if (turns.length) return turns.filter((turn) => turn.question).slice(-8);
  const questions = earlier.map((item) => item.trim()).filter(Boolean).slice(-8);
  return questions.map((question, index) => ({
    question,
    answer: index === questions.length - 1 && last ? last : emptyAnswer(question),
  }));
}

export function resolveFollowUp(projects: Project[], question: string, turns: ChatTurn[]): FollowUp {
  const asked = question.replace(/\s+/g, " ").trim();
  const recent = turns.filter((turn) => turn.question).slice(-8);
  if (!asked || recent.length === 0) return { question: asked, continued: false, stance: "alone" };
  if (isListFollowUp(asked) || CHALLENGE.test(folded(asked))) return { question: asked, continued: false, stance: "stay" };
  const subject = workingSubject(projects, recent);
  if (!subject) return { question: completeQuestion(asked, projects), continued: false, stance: "alone" };
  const missingPlace = unmatchedPlace(asked, projects);
  if (missingPlace) return { question: asked, continued: true, missingPlace, stance: "stay" };
  const stance = followStance(asked, subject, projects);
  if (stance === "alone") return { question: completeQuestion(asked, projects), continued: false, stance };
  if (stance === "leave") return { question: leaveQuestion(asked, subject, projects), continued: false, stance };
  return { question: rewrite(asked, subject, projects), continued: true, stance: "stay" };
}

export function workingSubject(projects: Project[], turns: ChatTurn[]): Subject | null {
  const prior = lastRealTurn(turns);
  return prior ? readSubject(projects, prior) : null;
}

export function lastRealAnswer(turns: ChatTurn[]): Answer | null {
  return lastRealTurn(turns)?.answer ?? null;
}

function lastRealTurn(turns: ChatTurn[]) {
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    if (!turn) continue;
    if (holdsSubject(turn)) return turn;
  }
  return null;
}

function holdsSubject(turn: ChatTurn) {
  if (isListFollowUp(turn.question) || CHALLENGE.test(folded(turn.question))) return false;
  return realAnswer(turn.answer);
}

function realAnswer(answer: Answer) {
  const lead = answer.lead.trim();
  if (!lead) return false;
  if (/\bis not here\.$/i.test(lead)) return false;
  if (answer.list.length || answer.evidence.length || answer.rank.length || answer.line.length || answer.sourceLine) return true;
  if (/\d/.test(lead) || /\b(finishes|progress|behind|ahead|open|closed|overdue)\b/i.test(lead)) return true;
  return false;
}

function followStance(question: string, subject: Subject, projects: Project[]): FollowUp["stance"] {
  const ask = readAsk(question, projects);
  const text = folded(question);
  if (leavesSubject(ask, subject, text)) return "leave";
  if (staysOnSubject(question, ask, subject)) return "stay";
  return "alone";
}

function leavesSubject(ask: Ask, subject: Subject, text: string) {
  if (ask.pointer) return false;
  if (PROJECT_SCOPE.test(text) || CORRECTION.test(text) && PROJECT_SCOPE.test(text)) return Boolean(subject.measure);
  if (OTHER_TRADES.test(text) && (subject.measure === "finish" || subject.measure === "progress" || FINISH.test(text))) return true;
  if (ask.trade && subject.trade && ask.trade !== subject.trade && sameOrKeptMeasure(ask, subject)) return true;
  if (ask.trade && subject.measure === "finish" && !PROGRESS.test(text) && !ask.source) return true;
  if (ask.source && subject.source && ask.source !== subject.source && ask.source !== "issues" && subject.measure === "records" && !ask.measure) return true;
  if (ask.places.length && subject.places.length && ask.places.join("|") !== subject.places.join("|") && subject.measure === "records" && !completeRecordAsk(ask, text)) return true;
  return false;
}

function staysOnSubject(question: string, ask: Ask, subject: Subject) {
  const text = folded(question);
  if (ask.pointer) return true;
  if (ask.places.length && subject.measure === "records" && !completeRecordAsk(ask, text)) return true;
  if (ask.missingPlace && subject.measure === "records") return true;
  if ((ask.meaning || ask.overdue) && subject.measure === "records" && !ask.source) return true;
  if (subject.trade && sameTradeMeasure(ask, subject)) return true;
  if (FINISH.test(text) && !ask.trade && !PROJECT_SCOPE.test(text) && (subject.trade || subject.measure === "finish" || subject.measure === "progress")) return true;
  if (ask.measure === "progress" && subject.measure === "progress" && (ask.trade === subject.trade || !ask.trade) && /\b(location|where|floor|place)\b/.test(text)) return true;
  if (RISK.test(text) && subject.measure === "critical") return true;
  if (/\bis that when\b/.test(text) && (subject.trade || subject.measure === "finish")) return true;
  if (/\bsame for\b/.test(text) && (ask.trade || ask.places.length || subject.measure)) return true;
  if (subject.measure === "records" && dependsOnRecords(ask)) return true;
  return false;
}

function sameOrKeptMeasure(ask: Ask, subject: Subject) {
  if (!ask.measure) return true;
  if (ask.measure === subject.measure) return true;
  return sameTradeMeasure(ask, subject) || (subject.measure === "progress" && ask.measure === "finish") || (subject.measure === "finish" && ask.measure === "progress");
}

function completeRecordAsk(ask: Ask, text: string) {
  return Boolean(ask.source) && (ask.count || /\b(how many|are there|is there|show|list)\b/.test(text));
}

function sameTradeMeasure(ask: Ask, subject: Subject) {
  if (!subject.trade) return false;
  if (ask.trade && ask.trade !== subject.trade) return false;
  const measures = new Set([ask.measure, subject.measure]);
  return measures.has("progress") && measures.has("finish");
}

function dependsOnRecords(ask: Ask) {
  if (ask.source || ask.trade || ask.places.length || ask.grain || ask.measure === "progress" || ask.measure === "finish" || ask.measure === "critical") return false;
  return ask.count || Boolean(ask.meaning) || ask.overdue;
}

type Ask = {
  measure: Subject["measure"];
  source: string;
  meaning: Subject["meaning"];
  overdue: boolean;
  places: string[];
  trade: string;
  grain: boolean;
  pointer: boolean;
  missingPlace: string;
  count: boolean;
};

function readAsk(question: string, projects: Project[]): Ask {
  const text = folded(question);
  const trade = namedTrade(question, projects);
  const places = namedPlaces(question, projects);
  const source = sourceName(text);
  const grain = GRAIN.test(text) && !trade && places.length === 0;
  let measure: Subject["measure"] = "";
  if (FINISH.test(text)) measure = "finish";
  else if (/\bcritical path\b/.test(text)) measure = "critical";
  else if (PROGRESS.test(text) || grain || (trade && !source && !/\b(punch|rfis?|issues?|acc|cxalloy)\b/.test(text))) measure = "progress";
  else if (source || /\b(punch|rfis?|issues?)\b/.test(text)) measure = "records";
  return {
    measure,
    source,
    meaning: askedMeaning(text),
    overdue: /\boverdue\b/.test(text),
    places,
    trade,
    grain,
    pointer: POINTERS.test(text),
    missingPlace: unmatchedPlace(question, projects),
    count: /\b(how many|how much|are there|is there)\b/.test(text),
  };
}

function completeQuestion(question: string, projects: Project[]) {
  const ask = readAsk(question, projects);
  const grain = namedGrain(question);
  if (ask.grain && !ask.source && grain && !FINISH.test(folded(question))) return `How many ${grain} are behind?`;
  if (ask.trade && ask.measure === "progress" && !PROGRESS.test(folded(question)) && !FINISH.test(folded(question))) {
    return `What is ${ask.trade} progress?`;
  }
  if (PROJECT_SCOPE.test(folded(question)) && FINISH.test(folded(question))) return "What is the project finish date?";
  return question;
}

function leaveQuestion(question: string, subject: Subject, projects: Project[]) {
  const text = folded(question);
  const ask = readAsk(question, projects);
  const measure = FINISH.test(text) || subject.measure === "finish" ? "finish" : subject.measure;
  if (OTHER_TRADES.test(text) && measure === "finish") {
    return subject.trade
      ? `What are the finish dates for the other trades besides ${subject.trade}?`
      : "What are the finish dates for the other trades?";
  }
  if ((PROJECT_SCOPE.test(text) || CORRECTION.test(text)) && measure === "finish") return "What is the project finish date?";
  if ((PROJECT_SCOPE.test(text) || CORRECTION.test(text)) && measure === "records") {
    const source = sourcePhrase(ask.source || subject.source);
    const status = ask.meaning || subject.meaning;
    const label = status === "open" ? "open " : status === "closed" ? "closed " : status === "draft" ? "draft " : "";
    if (source) return `How many ${label}${source} are there?`.replace(/\s+/g, " ").trim();
  }
  if ((PROJECT_SCOPE.test(text) || CORRECTION.test(text)) && measure === "progress") return "What is the project progress?";
  if (ask.trade && measure === "finish" && !PROGRESS.test(text)) return `What is the ${ask.trade} finish date?`;
  if (ask.trade && (measure === "progress" || measure === "rank" || PROGRESS.test(text))) return `What is ${ask.trade} progress?`;
  if (ask.places.length && measure === "records") return rewrite(question, { ...subject, places: ask.places, trade: "" }, projects);
  if (ask.source && ask.source !== subject.source) return completeQuestion(question, projects);
  return completeQuestion(question, projects);
}

function namedGrain(question: string) {
  const text = folded(question);
  if (/\bcategories\b/.test(text)) return "categories";
  if (/\bfloors\b/.test(text)) return "floors";
  if (/\bareas\b/.test(text)) return "areas";
  if (/\bplaces\b/.test(text)) return "places";
  if (/\btrades\b/.test(text)) return "trades";
  return "";
}

function rewrite(question: string, subject: Subject, projects: Project[]) {
  const text = folded(question);
  const place = namedPlaces(question, projects);
  const askedTrade = namedTrade(question, projects);
  const trade = askedTrade || subject.trade;
  const askedSource = sourceName(text);
  const meaning = askedMeaning(text) || subject.meaning;
  const overdue = /\boverdue\b/.test(text);
  if (RISK.test(text) && (subject.kind === "critical" || POINTERS.test(text))) {
    return "Are any of the critical path activities at risk of being delayed?";
  }
  if ((FINISH.test(text) || /\bis that when\b/.test(text)) && trade) {
    return `What is the ${trade} finish date?`;
  }
  if (askedTrade && askedTrade !== subject.trade && (subject.measure === "progress" || subject.measure === "finish" || subject.measure === "rank")) {
    if (subject.measure === "finish" || FINISH.test(text)) return `What is the ${askedTrade} finish date?`;
    return `What is ${askedTrade} progress?`;
  }
  if (askedSource === "procore-punch" || askedSource === "procore-rfi" || askedSource === "acc-issues" || askedSource === "cxalloy-issues" || askedSource === "issues") {
    const source = sourcePhrase(askedSource);
    const status = overdue ? "overdue " : meaning === "open" ? "open " : meaning === "closed" ? "closed " : meaning === "draft" ? "draft " : "";
    const places = keptPlaces(place, text, subject, askedTrade);
    const where = places.length ? ` in ${joinNames(places)}` : "";
    const see = /\b(show|list|drill down|just the ones|the ones)\b/.test(text);
    if (see) return `Show the ${status}${source}${where}`.replace(/\s+/g, " ").trim();
    return where ? `How many ${status}${source} are${where}?`.replace(/\s+/g, " ").trim() : `How many ${status}${source} are there?`.replace(/\s+/g, " ").trim();
  }
  if (subject.kind === "progress" && (/\blocation\b|\bwhere\b|\bfloor\b|\bplace\b/.test(text) || POINTERS.test(text)) && trade) {
    if (!folded(question).includes(trade.toLowerCase())) return `${question.replace(/[?]+$/, "")} for ${trade}?`;
    return question;
  }
  if (subject.kind === "records" || subject.source) {
    const source = sourcePhrase(subject.source);
    const status = overdue ? (meaning === "closed" ? "closed overdue " : meaning === "draft" ? "draft overdue " : "open overdue ") : meaning === "open" ? "open " : meaning === "closed" ? "closed " : meaning === "draft" ? "draft " : "";
    const places = keptPlaces(place, text, subject, askedTrade);
    const where = places.length ? ` in ${joinNames(places)}` : "";
    const see = /\b(show|list|drill down|just the ones|the ones)\b/.test(text);
    if (source && (POINTERS.test(text) || place.length || STATUS.test(text) || overdue || /\b(how many|how much|show|list|drill down|just the ones|the ones)\b/.test(text))) {
      if (see) return `Show the ${status}${source}${where}`.replace(/\s+/g, " ").trim();
      return where ? `How many ${status}${source} are${where}?`.replace(/\s+/g, " ").trim() : `How many ${status}${source} are there?`.replace(/\s+/g, " ").trim();
    }
  }
  const kept = [
    trade && !folded(question).includes(trade.toLowerCase()) ? trade : "",
    ...((POINTERS.test(text) ? subject.places : []).filter((name) => !folded(question).includes(name.toLowerCase()))),
    subject.source && !sourceName(text) ? sourcePhrase(subject.source) : "",
    meaning === "open" && !/\bopen\b/.test(text) && !/\bclosed\b/.test(text) ? "open" : "",
  ].filter(Boolean);
  if (kept.length === 0) return question;
  return `${question.replace(/[?]+$/, "")} for ${kept.join(", ")}?`;
}

function keptPlaces(named: string[], text: string, subject: Subject, askedTrade: string) {
  if (named.length) return named;
  if (askedTrade) return [];
  if (POINTERS.test(text) || STATUS.test(text) || /\boverdue\b/.test(text) || /\b(how many|how much)\b/.test(text)) return subject.places;
  return [];
}

function askedMeaning(text: string): Subject["meaning"] {
  if (/\bclosed\b/.test(text) && !/\bopen\b/.test(text)) return "closed";
  if (/\bdraft\b/.test(text)) return "draft";
  if (/\b(open|outstanding)\b/.test(text)) return "open";
  return "";
}

function unmatchedPlace(question: string, projects: Project[]) {
  const text = folded(question);
  const ranks = [...new Set(projects.flatMap((project) => project.locations.map((place) => place.rank.toLowerCase())).concat(["floor", "level", "hall", "zone", "building", "room"]))];
  for (const rank of ranks.sort((a, b) => b.length - a.length)) {
    const match = text.match(new RegExp(`\\b${escapeRegExp(rank)}\\s+([a-z0-9-]+)\\b`));
    if (!match) continue;
    const phrase = `${rank} ${match[1]}`;
    const known = projects.some((project) => project.locations.some((place) => folded(place.name) === phrase));
    if (!known) return titlePlace(phrase);
  }
  return "";
}

function titlePlace(phrase: string) {
  return phrase.replace(/\b([a-z])/g, (letter) => letter.toUpperCase());
}

function readSubject(projects: Project[], turn: ChatTurn): Subject {
  const answer = turn.answer;
  const trade = namedTrade(answer.scopes.join(" "), projects) || namedTrade(answer.cardTitle, projects) || tradeFromRank(answer, projects) || namedTrade(answer.lead, projects) || namedTrade(turn.question, projects);
  const places = placesFromAnswer(projects, turn);
  const source = sourceFromAnswer(answer);
  const meaning = meaningFromScopes(answer);
  const kind = kindOf(answer);
  return {
    trade,
    places,
    source,
    meaning,
    kind,
    measure: kind === "finish" ? "finish" : kind === "progress" || kind === "rank" ? "progress" : kind === "critical" ? "critical" : kind === "records" ? "records" : "",
    records: [...answer.list, ...answer.evidence].map((row) => row.key).filter(Boolean),
    lead: answer.lead,
  };
}

function kindOf(answer: Answer): Subject["kind"] {
  const fields = folded(`${answer.sourceLine} ${answer.scopes.join(" ")} ${answer.cardTitle} ${answer.lead}`);
  if (/\bcritical path\b/.test(fields) || /critical activities/i.test(answer.cardTitle)) return "critical";
  if (/\bfinish/.test(fields) || /\bfinishes\b/.test(fields)) return "finish";
  if (/\bprogress\b|\bbehind\b|\bahead\b/.test(fields) || /doxel/i.test(answer.sourceLine) || answer.rank.some((row) => row.days !== undefined && row.days !== null)) return "progress";
  if (answer.list.length || answer.evidence.length || /\b(punch|rfi|issue)/.test(fields)) return "records";
  if (answer.rank.length) return "rank";
  return "other";
}

function tradeFromRank(answer: Answer, projects: Project[]) {
  if (answer.rank[0] && /by trade/i.test(answer.cardTitle) && /\bfurthest\b/i.test(`${answer.lead} ${answer.cardTitle}`)) return answer.rank[0].label;
  if (answer.rank[0] && /by trade/i.test(answer.cardTitle) && answer.rank.length === 1) return answer.rank[0].label;
  return namedTrade(answer.cardTitle, projects);
}

function placesFromAnswer(projects: Project[], turn: ChatTurn) {
  const answer = turn.answer;
  if (answer.rank.length && /by place|by floor|location/i.test(answer.cardTitle)) {
    return answer.rank.map((row) => row.label).filter(Boolean);
  }
  const named = namedPlaces(`${answer.scopes.join(" ")} ${answer.lead}`, projects);
  if (named.length) return named;
  const rows = [...answer.list, ...answer.evidence];
  const labels = [...new Set(rows.map((row) => row.place).filter(Boolean))];
  if (labels.length && labels.length <= 6) return labels;
  return [];
}

function sourceFromAnswer(answer: Answer) {
  const rows = [...answer.list, ...answer.evidence];
  return sourceName(`${answer.sourceLine} ${answer.scopes.join(" ")} ${answer.cardTitle} ${rows[0]?.source ?? ""}`);
}

function meaningFromScopes(answer: Answer): Subject["meaning"] {
  const text = folded(answer.scopes.join(" "));
  if (/\bclosed\b/.test(text) && !/\bopen\b/.test(text)) return "closed";
  if (/\bdraft\b/.test(text)) return "draft";
  if (/\bopen\b/.test(text)) return "open";
  if (/\bclosed\b/.test(folded(answer.lead)) && !/\bopen\b/.test(folded(answer.lead))) return "closed";
  if (/\bopen\b/.test(folded(answer.lead))) return "open";
  return "";
}

function sourceName(text: string): string {
  const foldedText = folded(text);
  if (/\bcxalloy\b/.test(foldedText)) return "cxalloy-issues";
  if (/\bacc\b/.test(foldedText)) return "acc-issues";
  if (/\bissues?\b/.test(foldedText)) return "issues";
  if (/\bpunch\b/.test(foldedText)) return "procore-punch";
  if (/\brfis?\b/.test(foldedText)) return "procore-rfi";
  if (/\bdoxel\b|\bprogress\b/.test(foldedText)) return "doxel-progress";
  if (/\b(p6|primavera|schedule|critical path)\b/.test(foldedText)) return "p6-schedule";
  return "";
}

function sourcePhrase(source: string) {
  if (source === "procore-punch") return "punch items";
  if (source === "procore-rfi") return "RFIs";
  if (source === "acc-issues") return "ACC issues";
  if (source === "cxalloy-issues") return "CxAlloy issues";
  if (source === "issues") return "issues";
  return "";
}

export function namedPlaces(question: string, projects: Project[]) {
  const text = folded(question);
  const names = [...new Set(projects.flatMap((project) => project.locations.map((place) => place.name)).filter(Boolean))];
  return names
    .sort((a, b) => b.length - a.length)
    .filter((name) => {
      const key = folded(name);
      if (!key) return false;
      return new RegExp(`\\b${escapeRegExp(key)}\\b`, "i").test(text);
    });
}

export function namedTrade(question: string, projects: Project[]) {
  const text = folded(question);
  const names = [...new Set(projects.flatMap((project) => [
    ...project.trades,
    ...project.datasets.flatMap((dataset) => dataset.versions.flatMap((version) => version.records.flatMap((record) => [record.trade || "", record.tradeRaw || ""]))),
  ]).filter((name) => name && name.toLowerCase() !== "overall"))];
  const exact = names.sort((a, b) => b.length - a.length).find((name) => new RegExp(`\\b${escapeRegExp(folded(name))}\\b`, "i").test(text));
  if (exact) return exact;
  const places = namedPlaces(question, projects);
  const placeWords = new Set(places.flatMap((name) => folded(name).split(/[^a-z0-9]+/).filter(Boolean)));
  const ranks = new Set(projects.flatMap((project) => project.locations.map((place) => place.rank.toLowerCase())).concat(["floor", "level", "hall", "zone", "building", "room"]));
  const words = text.split(/[^a-z0-9]+/).filter((word) => word.length >= 4 && !placeWords.has(word) && !ranks.has(word));
  return names.find((name) => words.some((word) => folded(name) === word || folded(name).startsWith(`${word} `))) ?? "";
}

function joinNames(names: string[]) {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function folded(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function emptyAnswer(question: string): Answer {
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
