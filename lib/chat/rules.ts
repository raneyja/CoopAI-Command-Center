import type { ToolArgs, ToolCall } from "../answer-types";
import { splitParts } from "./check";
import { HOLDER_NOTE, alikeSentences, conflictSentence, gapSentence, materialGaps } from "./present";
import type { Computed } from "./tools";

export type Used = { id: string; call: ToolCall; computed?: Computed };

const MARKER = /(?:^|\n|(?<=[.!?)"\]])\s+)[\s>*_`\[(]*(?:uses|used results|results used|evidence used)[*_`]*\s*:\s*([^\n]*?)\s*$/i;

/** Splits off the closing line in which the model names the results its answer relies on. */
export function takeUsed(text: string): { text: string; ids: string[] | null } {
  const match = text.match(MARKER);
  if (!match) return { text, ids: null };
  const body = match[1]!.replace(/[*_`\]\)]+$/g, "").replace(/[.\]\)*_`\s]+$/, "").trim();
  const ids = (body.match(/\br\d+\b/gi) ?? []).map((id) => id.toLowerCase());
  const leftover = body.replace(/\br\d+\b|\band\b|\bresults?\b|[\s,;&`*_\[\]()"'/]/gi, "");
  if (ids.length ? leftover !== "" : !/^(none|nothing|-|—|n\/a)?$/i.test(body)) return { text, ids: null };
  return { text: text.slice(0, match.index).trim(), ids: [...new Set(ids)] };
}

const SUPERLATIVE = /(?<!\bat\s)\b(most|fewest|least|top|highest|lowest|largest|biggest|greatest|smallest|worst|furthest|farthest|oldest|longest)\b(?!\s+(?:recent|recently|likely|of\b|important|relevant|down|up[- ]to[- ]date|current|latest|urgent))/i;

export function asksForRanking(question: string) {
  return SUPERLATIVE.test(question.replace(/\bfor the most part\b|\b(?:on|at) the (?:top|bottom|highest|lowest)\b|\b(?:top|highest|lowest) (?:floor|level|story|storey|deck)\b/gi, ""));
}

const GROUP_WORDS: [RegExp, string[]][] = [
  [/\b(compan(y|ies)|contractors?|subcontractors?|subs?|vendors?|suppliers?)\b/i, ["company", "ball"]],
  [/\b(trades?|disciplines?)\b/i, ["trade", "detail"]],
];

function scopeKey(u: Used) {
  const { sources: _s, projects: _p, limit: _l, show: _w, ...rest } = u.call.args;
  return `${u.call.name}:${JSON.stringify(rest)}`;
}

/** Returns why an answer to a ranking question is not backed by one complete ranking. */
export function rankingProblem(question: string, used: Used[]): string {
  if (!asksForRanking(question)) return "";
  const data = used.filter((u) => u.computed);
  if (!data.length) return "";
  const ranked = data.filter((u) => u.computed!.result.ranking);
  const wanted = GROUP_WORDS.find(([pattern]) => new RegExp(`\\b(which|what|top(\\s+\\w+)?)\\s+(\\w+\\s+)?${pattern.source}`, "i").test(question));
  const fitting = wanted ? ranked.filter((u) => wanted[1].includes(u.computed!.result.filters.groupBy)) : ranked;
  if (!fitting.length) {
    // An empty result has nothing to rank.
    if (data.every((u) => u.computed!.result.total === 0)) return "";
    return "This question asks for a ranking. Call one tool over the whole scope with groupBy (or an ordering sort for single records) and base the answer on that result's ranking. Do not compare separate counts or a partial list.";
  }
  const seen = new Set<string>();
  for (const u of fitting) {
    if (!u.computed!.result.filters.groupBy) continue;
    const key = scopeKey(u);
    if (seen.has(key) && !/\b(each|per|separately|both)\b/i.test(question)) {
      return "These are separate rankings over parts of the scope. Run one call that covers all of those sources or projects together and use that single ranking.";
    }
    seen.add(key);
  }
  if (/\bmost\b.*\bactivit/i.test(question) && fitting.every((u) => u.computed!.kind === "schedule" && u.computed!.result.ranking!.by !== "count")) {
    return 'Rank schedule groups by number of activities with groupBy and sort "count".';
  }
  return "";
}

const LOW = /\b(fewest|least|lowest|smallest)\b/i;

function groupCounts(c: Computed) {
  if (c.kind === "progress") return [];
  return c.result.groups.map((group) => ({ label: group.label, count: group.count }));
}

function leadersOf(counts: Map<string, number>, low: boolean) {
  const values = [...counts.values()];
  if (!values.length) return [] as string[];
  const target = low ? Math.min(...values) : Math.max(...values);
  return [...counts.entries()].filter(([, count]) => count === target).map(([label]) => label).sort();
}

/** True when treating look-alike names as one company or trade would change who leads. */
export function rankingCouldChange(question: string, used: Used[]) {
  if (!asksForRanking(question)) return false;
  const low = LOW.test(question);
  for (const u of used) {
    const c = u.computed;
    if (!c?.result.ranking || !(c.result.alikeNames ?? []).length) continue;
    if (c.kind === "progress") return true;
    const counts = new Map(groupCounts(c).map((group) => [group.label, group.count]));
    if (!counts.size) continue;
    const before = leadersOf(counts, low).join("\0");
    const after = new Map(counts);
    for (const pair of c.result.alikeNames ?? []) {
      const [a, b] = pair.names;
      const sum = (after.get(a) ?? 0) + (after.get(b) ?? 0);
      const keep = leadersOf(counts, low).includes(b) && !leadersOf(counts, low).includes(a) ? b : a;
      after.delete(a);
      after.delete(b);
      after.set(keep, sum);
    }
    if (leadersOf(after, low).join("\0") !== before) return true;
  }
  return false;
}

function namesLeader(used: Used[], text: string) {
  const leaders = used.flatMap((u) => u.computed?.result.ranking?.leaders ?? []);
  if (!text) return leaders.length > 0;
  return leaders.some((name) => text.toLowerCase().includes(name.toLowerCase()));
}

/** Drops a ranking winner when look-alike names could change who leads. */
export function withoutUnsettledWinner(question: string, text: string, used: Used[]) {
  if (!rankingCouldChange(question, used) || !namesLeader(used, text)) return text;
  const kept = splitParts(text).filter((part) => !namesLeader(used, part));
  return kept.join(" ");
}

const has = (text: string, n: number) => new RegExp(`(?<![\\d.,])${n}(?![\\d]|[.,]\\d)`).test(text.replace(/(\d),(\d{3})/g, "$1$2"));
const mentions = (text: string, name: string) => text.toLowerCase().includes(name.toLowerCase());

/** Caveats the answer must carry. Each has a test for whether the text already says it. */
export function requiredNotes(question: string, used: Used[], context: Used[]): { note: string; said: (text: string) => boolean }[] {
  const notes: { note: string; said: (text: string) => boolean }[] = [];
  for (const u of used) {
    const c = u.computed;
    if (!c) continue;
    for (const m of materialGaps(c)) {
      notes.push({
        note: gapSentence(c, m),
        said: (text) => splitParts(text).some((part) => has(part, m.count) && /\b(no|without|missing|lack\w*|blank|unassigned|unmapped|unspecified|unknown|empty|not|isn't|aren't|don't|doesn't|haven't|hasn't)\b/i.test(part)),
      });
    }
    const viaHolder = c.kind === "records" && (c.result.filters.groupBy === "ball" || Boolean(c.result.filters.ball?.include?.length)) && GROUP_WORDS[0]![0].test(question);
    if (c.kind === "records" && (c.result.holderUsed || viaHolder)) {
      notes.push({ note: HOLDER_NOTE, said: (text) => /\b(hold\w*|held|holder\w*|assign\w*|ball[- ]in[- ]court|responsible|next action|owner\w*)\b/i.test(text) });
    }
    for (const [i, pair] of (c.result.alikeNames ?? []).entries()) {
      notes.push({
        note: alikeSentences(c)[i]!,
        said: (text) => mentions(text, pair.names[0]) && mentions(text, pair.names[1]) && /\bsettings\b/i.test(text) && /\b(may be the same|same company|same trade)\b/i.test(text),
      });
    }
    const conflict = conflictSentence(c);
    if (conflict) notes.push({ note: conflict, said: (text) => /inconsisten|conflict|after (its|the|their)?\s*finish|before (its|the|their)?\s*start|out of order/i.test(text) });

    const f = c.result.filters;
    const chosen = [...(f.trades.include ?? []), ...(f.companies.include ?? []), ...(f.ball?.include ?? []), ...(c.kind === "progress" ? f.places.include ?? [] : [])];
    const swapped = chosen.filter((name) => !mentions(question, name) && standIn(question, name, context));
    if (swapped.length) {
      notes.push({ note: `This uses ${swapped.join(", ")}.`, said: (text) => swapped.every((name) => mentions(text, name)) });
    }
  }
  return notes.filter((n, i) => notes.findIndex((o) => o.note === n.note) === i);
}

/** Whether a chosen name stands in for a different name the user asked about. */
function standIn(question: string, name: string, context: Used[]) {
  const lower = name.toLowerCase();
  const offered = context.some((u) =>
    ((u.call.result.notInThisSource as { relatedNames: string[] }[] | undefined) ?? []).some((a) => a.relatedNames.some((r) => r.toLowerCase() === lower)),
  );
  if (offered) return true;
  const words = lower.split(/\s+/);
  return words.length > 1 && words[0]!.length > 3 && new RegExp(`\\b${words[0]!.replace(/[^a-z0-9]/g, ".")}\\b`, "i").test(question);
}

const SUBJECTS = ["trades", "places", "companies", "ball", "categories", "projects"];

/** A follow-up that only swaps the subject should keep every other filter. */
export function swapProblem(question: string, previous: Used[], used: Used[]): string {
  const q = question.trim();
  if (q.split(/\s+/).length > 8 || /\b(all|any|every\w*|overall|total|regardless|whole|entire)\b/i.test(q) || !/^(and\b|what about\b|how about\b|same (for|with)\b|now\b)/i.test(q)) return "";
  const before = previous.filter((u) => u.computed);
  const after = used.filter((u) => u.computed);
  if (before.length !== 1 || after.length !== 1 || before[0]!.call.name !== after[0]!.call.name) return "";
  const a = before[0]!.call.args;
  const b = after[0]!.call.args;
  const same = (k: string) => JSON.stringify(norm(a[k])) === JSON.stringify(norm(b[k]));
  const changed = SUBJECTS.filter((k) => !same(k));
  if (changed.length !== 1 || !a[changed[0]!] || !b[changed[0]!]) return "";
  const dropped = Object.keys(a).filter((k) => !SUBJECTS.includes(k) && !["show", "limit", "sort", "holderForCompany"].includes(k) && b[k] === undefined);
  if (!dropped.length) return "";
  return `This follow-up only swaps the subject, so keep the earlier scope. Call again with the previous ${dropped.join(", ")} from ${before[0]!.id}.`;
}

function norm(value: ToolArgs[string]) {
  if (Array.isArray(value)) return { include: value };
  return value ?? null;
}
