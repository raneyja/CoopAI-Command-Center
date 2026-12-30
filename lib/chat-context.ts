import { isListFollowUp, type Answer, type AnswerSlots } from "./answer";
import type { Project } from "./types";

export type ChatTurn = { question: string; answer: Answer };

const CHALLENGE = /\b(are you sure|you sure|is that right|that cannot be|that can't be)\b/;

export function recentChat(turns: ChatTurn[], earlier: string[] = [], last?: Answer): ChatTurn[] {
  if (turns.length) return turns.filter((turn) => turn.question).slice(-8);
  const questions = earlier.map((item) => item.trim()).filter(Boolean).slice(-8);
  return questions.map((question, index) => ({
    question,
    answer: index === questions.length - 1 && last ? last : emptyAnswer(question),
  }));
}

export function lastRealAnswer(turns: ChatTurn[]): Answer | null {
  return lastRealTurn(turns)?.answer ?? null;
}

export function lastRealSlots(turns: ChatTurn[]): AnswerSlots | null {
  const prior = lastRealTurn(turns);
  return prior?.answer.slots ?? null;
}

export function unmatchedPlace(question: string, projects: Project[]) {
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
  const names = tradeNames(projects);
  const exact = names.sort((a, b) => b.length - a.length).find((name) => new RegExp(`\\b${escapeRegExp(folded(name))}\\b`, "i").test(text));
  if (exact) return exact;
  const places = namedPlaces(question, projects);
  const placeWords = new Set(places.flatMap((name) => folded(name).split(/[^a-z0-9]+/).filter(Boolean)));
  const ranks = new Set(projects.flatMap((project) => project.locations.map((place) => place.rank.toLowerCase())).concat(["floor", "level", "hall", "zone", "building", "room"]));
  const words = text.split(/[^a-z0-9]+/).filter((word) => word.length >= 4 && !placeWords.has(word) && !ranks.has(word));
  return names.find((name) => words.some((word) => folded(name) === word || folded(name).startsWith(`${word} `))) ?? "";
}

export function realTrade(name: string, projects: Project[]) {
  const want = folded(name);
  if (!want) return "";
  return tradeNames(projects).find((trade) => folded(trade) === want) ?? "";
}

export function realPlace(name: string, projects: Project[]) {
  const want = folded(name);
  if (!want) return "";
  return projects.flatMap((project) => project.locations.map((place) => place.name)).find((place) => folded(place) === want) ?? "";
}

export function realCompany(name: string, projects: Project[]) {
  const want = folded(name);
  if (!want) return "";
  return projects.flatMap((project) => project.companies).find((company) => folded(company) === want) ?? "";
}

export function realProject(name: string, projects: Project[]) {
  const want = folded(name);
  if (!want) return "";
  return projects.find((project) => folded(project.name) === want)?.name ?? "";
}

export function slotsFromAnswer(answer: Answer): AnswerSlots {
  if (answer.slots) return answer.slots;
  return {
    measure: "",
    source: "",
    status: "",
    place: "",
    trade: "",
    records: [...answer.list, ...answer.evidence].map((row) => row.key).filter(Boolean),
  };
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
  if (answer.slots?.measure || answer.slots?.source || answer.slots?.trade) return true;
  if (answer.list.length || answer.evidence.length || answer.rank.length || answer.line.length || answer.sourceLine) return true;
  if (/\d/.test(lead) || /\b(finishes|progress|behind|ahead|open|closed|overdue)\b/i.test(lead)) return true;
  return false;
}

function tradeNames(projects: Project[]) {
  return [...new Set(projects.flatMap((project) => [
    ...project.trades,
    ...project.datasets.flatMap((dataset) => dataset.versions.flatMap((version) => version.records.flatMap((record) => [record.trade || "", record.tradeRaw || ""]))),
  ]).filter((name) => name && name.toLowerCase() !== "overall"))];
}

function titlePlace(phrase: string) {
  return phrase.replace(/\b([a-z])/g, (letter) => letter.toUpperCase());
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
