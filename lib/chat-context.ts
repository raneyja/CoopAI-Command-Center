import { isListFollowUp, type Answer } from "./answer";
import type { Project } from "./types";

export type ChatTurn = { question: string; answer: Answer };

export type FollowUp = {
  question: string;
  continued: boolean;
  missingPlace?: string;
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

const POINTERS = /\b(these|those|them|that|here|this trade|these locations|those locations|those activities|these activities|the ones|just the ones)\b/;
const DRILL = /\b(drill down|just the ones|only the ones|only those|what about|same for|how about|only)\b/;
const FINISH = /\b(finish date|scheduled finish|when does|when will|finishes)\b/;
const RISK = /\b(at risk|being delayed|risk of delay|delayed)\b/;
const CHALLENGE = /\b(are you sure|you sure|is that right|that cannot be|that can't be)\b/;
const STATUS = /\b(closed|draft|overdue|open ones|closed ones)\b/;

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
  if (!asked || recent.length === 0) return { question: asked, continued: false };
  if (isListFollowUp(asked) || CHALLENGE.test(folded(asked))) return { question: asked, continued: false };
  const subject = workingSubject(projects, recent);
  if (!subject) return { question: asked, continued: false };
  if (!continues(asked, subject, projects)) return { question: asked, continued: false };
  const missingPlace = unmatchedPlace(asked, projects);
  if (missingPlace) return { question: asked, continued: true, missingPlace };
  return { question: rewrite(asked, subject, projects), continued: true };
}

export function workingSubject(projects: Project[], turns: ChatTurn[]): Subject | null {
  const prior = lastRealTurn(turns);
  return prior ? readSubject(projects, prior) : null;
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

function continues(question: string, subject: Subject, projects: Project[]) {
  const text = folded(question);
  if (startsFresh(text, subject, projects)) return false;
  if (POINTERS.test(text) || DRILL.test(text)) return true;
  if (FINISH.test(text) && subject.trade && !/\bproject finish\b/.test(text)) return true;
  if (RISK.test(text) && (subject.kind === "critical" || /\bactivit/.test(text))) return true;
  if (/\bis that when\b/.test(text) && (subject.trade || subject.kind === "finish")) return true;
  const place = namedPlaces(question, projects)[0] ?? "";
  const trade = namedTrade(question, projects);
  if (place && subject.kind === "records" && !namesFreshSource(text, subject.source)) return true;
  if (trade && (subject.kind === "progress" || subject.kind === "rank" || subject.kind === "finish") && (FINISH.test(text) || /\bprogress\b/.test(text))) return true;
  if (STATUS.test(text) && subject.kind === "records" && !namesFreshSource(text, subject.source)) return true;
  if (/\b(how many|how much|are there|is there)\b/.test(text) && subject.kind === "records" && dependsOnRecords(text, projects)) return true;
  return false;
}

function startsFresh(text: string, subject: Subject, projects: Project[]) {
  if (POINTERS.test(text) || DRILL.test(text)) return false;
  if (asksOwnMeasure(text, subject)) return true;
  if (/\b(which trade|furthest behind|furthest ahead|progress by)\b/.test(text)) return true;
  if (/\bwhat is\b/.test(text) && /\bprogress\b/.test(text) && namedTrade(text, projects) && namedTrade(text, projects) !== subject.trade) return true;
  if (/\bcritical path\b/.test(text) && subject.kind !== "critical") return true;
  if (namesFreshSource(text, subject.source)) return true;
  if (/\b(punch|rfis?|acc|cxalloy|issues?)\b/.test(text) && subject.kind !== "records") return true;
  if (FINISH.test(text) && !subject.trade) return true;
  return false;
}

function asksOwnMeasure(text: string, subject: Subject) {
  const progress = /\b(progress|behind|ahead|percent complete|how far along)\b/.test(text);
  const records = /\b(punch|rfis?|acc|cxalloy|issues?)\b/.test(text);
  const finish = FINISH.test(text);
  const critical = /\bcritical path\b/.test(text);
  if (progress && subject.kind !== "progress" && subject.kind !== "rank") return true;
  if (records && subject.kind !== "records") return true;
  if (finish && subject.kind !== "finish" && subject.kind !== "progress" && subject.kind !== "rank") return true;
  if (critical && subject.kind !== "critical") return true;
  if (/\b(how many|how much)\b/.test(text) && /\b(trades?|places?|floors?|areas?|activities|projects?|categories)\b/.test(text) && subject.kind === "records") return true;
  return false;
}

function dependsOnRecords(text: string, projects: Project[]) {
  if (sourceName(text) || namedTrade(text, projects) || namedPlaces(text, projects).length) return false;
  if (/\b(trades?|places?|floors?|areas?|activities|projects?|categories|progress|behind|ahead)\b/.test(text)) return false;
  return true;
}

function namesFreshSource(text: string, source: string) {
  const named = sourceName(text);
  return Boolean(named && named !== source);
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
  if (askedTrade && (DRILL.test(text) || /\bsame for\b/.test(text))) {
    if (subject.kind === "finish" || FINISH.test(text)) return `What is the ${askedTrade} finish date?`;
    if (subject.kind === "progress" || subject.kind === "rank") return `What is ${askedTrade} progress?`;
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
    if (source && (POINTERS.test(text) || DRILL.test(text) || place.length || STATUS.test(text) || overdue || /\b(how many|how much)\b/.test(text))) {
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
  if (POINTERS.test(text) || DRILL.test(text) || STATUS.test(text) || /\boverdue\b/.test(text) || /\b(how many|how much)\b/.test(text)) return subject.places;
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
  const text = `${turn.question} ${answer.lead} ${answer.rest} ${answer.scopes.join(" ")}`;
  const trade = namedTrade(turn.question, projects) || namedTrade(answer.lead, projects) || tradeFromLead(answer, projects);
  const places = placesFromAnswer(projects, turn);
  const source = sourceFromAnswer(answer, turn.question);
  const meaning = /\bclosed\b/.test(folded(text)) && !/\bopen\b/.test(folded(text)) ? "closed" : /\bopen\b/.test(folded(text)) ? "open" : "";
  const kind = kindOf(turn, answer);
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

function kindOf(turn: ChatTurn, answer: Answer): Subject["kind"] {
  const text = folded(`${turn.question} ${answer.lead} ${answer.cardTitle}`);
  if (/\bcritical path\b/.test(text) || /critical activities/i.test(answer.cardTitle)) return "critical";
  if (/\bfinish/.test(text) || /\bfinishes\b/.test(text)) return "finish";
  if (/\bprogress\b|\bbehind\b|\bahead\b/.test(text) || answer.rank.some((row) => row.days !== undefined && row.days !== null)) return "progress";
  if (answer.list.length || answer.evidence.length || /\b(punch|rfi|issue)/.test(text)) return "records";
  if (answer.rank.length) return "rank";
  return "other";
}

function tradeFromLead(answer: Answer, projects: Project[]) {
  if (answer.rank[0] && /by trade/i.test(answer.cardTitle)) return answer.rank[0].label;
  return namedTrade(`${answer.lead} ${answer.rest}`, projects);
}

function placesFromAnswer(projects: Project[], turn: ChatTurn) {
  const answer = turn.answer;
  if (answer.rank.length && /by place|by floor|location/i.test(`${answer.cardTitle} ${turn.question} ${answer.lead}`)) {
    return answer.rank.map((row) => row.label).filter(Boolean);
  }
  const named = namedPlaces(`${turn.question} ${answer.lead} ${answer.rest}`, projects);
  if (named.length) return named;
  const rows = [...answer.list, ...answer.evidence];
  const labels = [...new Set(rows.map((row) => row.place).filter(Boolean))];
  if (labels.length && labels.length <= 6) return labels;
  return [];
}

function sourceFromAnswer(answer: Answer, question: string) {
  return sourceName(`${question} ${answer.lead} ${answer.sourceLine} ${answer.scopes.join(" ")} ${answer.list[0]?.source ?? ""} ${answer.evidence[0]?.source ?? ""}`);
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
  const words = text.split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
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
