import type { ImportRecord, NameKind, Project } from "./types";

export type NameMatch = { kind: NameKind; from: string; to: string };
export type KeptApart = { kind: NameKind; a: string; b: string };
/** `raw` is a spelling in the file, or a name already on the project when `onProject` is set. */
export type NameSuggestion = { kind: NameKind; raw: string; to: string; onProject?: boolean };

const ENDINGS = new Set(["llc", "inc", "incorporated", "corp", "corporation", "co", "company", "ltd", "limited", "lp", "llp", "pllc", "plc", "pc"]);

export const nameKey = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();

const pairKey = (kind: NameKind, a: string, b: string) => [kind, ...[nameKey(a), nameKey(b)].sort()].join("\u0000");

function words(name: string) {
  const plain = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  const parts = plain.split(" ").filter(Boolean);
  while (parts.length > 1 && ENDINGS.has(parts[parts.length - 1]!)) parts.pop();
  return parts;
}

/** The name without capitals, punctuation, or a legal ending. */
export const plainName = (name: string) => words(name).join(" ");

function singular(word: string) {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** True when one edit turns one word into the other. */
function oneEdit(a: string, b: string) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.slice(i) === long.slice(i + 1);
}

function sameWord(a: string, b: string) {
  if (a === b || singular(a) === singular(b)) return true;
  // A longer form of the same word, such as Electric and Electrical.
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short.length >= 5 && long.startsWith(short) && /^(al|ical|ing|er|ers|s|es)$/.test(long.slice(short.length))) return true;
  // A misspelling only counts in a longer word, so short codes like A1 and A2 stay apart.
  return Math.min(a.length, b.length) >= 5 && oneEdit(a, b);
}

/** Small differences: spelling, plural, punctuation, capitals, and legal endings. */
export function looksAlike(a: string, b: string) {
  const x = words(a);
  const y = words(b);
  if (!x.length || x.length !== y.length) return false;
  return x.every((word, i) => sameWord(word, y[i]!));
}

/** The one project name a spelling plainly matches, or "". */
export function alikeName(raw: string, names: string[]) {
  const hits = names.filter((name) => nameKey(name) !== nameKey(raw) && looksAlike(raw, name));
  return hits.length === 1 ? hits[0]! : "";
}

export function keptApart(project: Pick<Project, "keptApart">, kind: NameKind, a: string, b: string) {
  const key = pairKey(kind, a, b);
  return (project.keptApart ?? []).some((pair) => pairKey(pair.kind, pair.a, pair.b) === key);
}

/** The project name a confirmed match gives this spelling, or "". */
export function matchedName(project: Pick<Project, "nameMatches">, kind: NameKind, raw: string) {
  const key = nameKey(raw);
  if (!key) return "";
  return (project.nameMatches ?? []).find((match) => match.kind === kind && nameKey(match.from) === key)?.to ?? "";
}

/** Follows confirmed matches to the name records are counted under. */
export function canonicalName(project: Pick<Project, "nameMatches">, kind: NameKind, name: string) {
  let current = name;
  for (let step = 0; step < 10; step++) {
    const next = matchedName(project, kind, current);
    if (!next || nameKey(next) === nameKey(current)) break;
    current = next;
  }
  return current;
}

/** The name a spelling counts under: a project name, or the name a confirmed match gives it. */
export function knownName(project: Pick<Project, "nameMatches">, kind: NameKind, raw: string, names: string[]) {
  const key = nameKey(raw);
  const exact = names.find((name) => nameKey(name) === key);
  if (exact) return canonicalName(project, kind, exact);
  const matched = matchedName(project, kind, raw);
  return matched ? canonicalName(project, kind, matched) : "";
}

export type NameRow = { name: string; looksLike: string; alsoSeen: string[] };

/** The Settings list, with look-alike names placed next to each other until someone decides. */
export function settingsNameRows(project: Pick<Project, "nameMatches" | "keptApart" | "companies" | "trades">, kind: NameKind): NameRow[] {
  const names = kind === "company" ? project.companies : project.trades;
  const pairs = alikePairs(project, kind, names);
  const looksLike = new Map<string, string>();
  const followers = new Map<string, string[]>();
  for (const [first, second] of pairs) {
    looksLike.set(nameKey(second), first);
    followers.set(nameKey(first), [...(followers.get(nameKey(first)) ?? []), second]);
  }
  const seen = new Set<string>();
  const ordered: string[] = [];
  const place = (name: string) => {
    const key = nameKey(name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    ordered.push(name);
    for (const next of followers.get(key) ?? []) place(next);
  };
  for (const name of names) {
    if (!looksLike.has(nameKey(name))) place(name);
  }
  for (const name of names) place(name);
  const matches = (project.nameMatches ?? []).filter((match) => match.kind === kind);
  return ordered.map((name) => ({
    name,
    looksLike: looksLike.get(nameKey(name)) ?? "",
    alsoSeen: matches.filter((match) => nameKey(match.to) === nameKey(name)).map((match) => match.from),
  }));
}

/** One short line when look-alike names on the list are still undecided. */
export function undecidedLine(kind: NameKind, count: number) {
  if (count <= 0) return "";
  const noun = kind === "company" ? (count === 1 ? "company" : "companies") : count === 1 ? "trade" : "trades";
  return `${count} ${noun} may be listed twice.`;
}

/** Pairs of names in use that look like one company or trade and were not kept apart. */
export function alikePairs(project: Pick<Project, "nameMatches" | "keptApart">, kind: NameKind, names: string[]) {
  const list = [...new Map(names.filter(Boolean).map((name) => [nameKey(canonicalName(project, kind, name)), canonicalName(project, kind, name)])).values()];
  const pairs: [string, string][] = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i]!, list[j]!];
      if (looksAlike(a, b) && !keptApart(project, kind, a, b)) pairs.push([a, b].sort((x, y) => x.localeCompare(y)) as [string, string]);
    }
  }
  return pairs.sort((x, y) => x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]));
}

/** Code suggestions for one import: spellings in the file, and project names that look alike. */
export function codeSuggestions(project: Project, fileNames: Record<NameKind, string[]>): NameSuggestion[] {
  const out: NameSuggestion[] = [];
  for (const kind of ["company", "trade"] as const) {
    const names = kind === "company" ? project.companies : project.trades;
    const raws = [...new Set(fileNames[kind].map((raw) => raw.trim()).filter(Boolean))];
    for (const raw of raws) {
      if (knownName(project, kind, raw, names)) continue;
      const to = alikeName(raw, names);
      if (to && !keptApart(project, kind, raw, to)) out.push({ kind, raw, to });
    }
    // Two new spellings in one file: the later one is offered the earlier one.
    const fresh = raws.filter((raw) => !knownName(project, kind, raw, names) && !out.some((s) => s.kind === kind && s.raw === raw));
    for (const [i, raw] of fresh.entries()) {
      const earlier = fresh.slice(0, i).find((other) => looksAlike(raw, other) && !keptApart(project, kind, raw, other));
      if (earlier) out.push({ kind, raw, to: earlier });
    }
    for (const [a, b] of alikePairs(project, kind, names)) out.push({ kind, raw: b, to: a, onProject: true });
  }
  return out;
}

/** Counts every accepted record under the names confirmed matches give it. */
export function applyNameMatches(project: Project) {
  for (const dataset of project.datasets) {
    for (const version of dataset.versions ?? []) {
      for (const record of version.records ?? []) applyToRecord(project, dataset.preset || "", record);
    }
  }
}

function applyToRecord(project: Project, preset: string, record: ImportRecord) {
  record.company = recount(project, "company", record.companyRaw, record.company, project.companies);
  if (preset === "doxel-progress" || preset === "p6-schedule") {
    // These rows are read by the trade written in the file. Only a confirmed match changes it.
    const written = (record.tradeRaw || record.trade || "").trim();
    record.trade = written ? canonicalName(project, "trade", written) : record.trade;
  } else {
    record.trade = recount(project, "trade", record.tradeRaw, record.trade, project.trades);
  }
}

function recount(project: Project, kind: NameKind, raw: string, current: string | null, names: string[]) {
  // The spelling in the file decides, so undoing a match restores the earlier counts.
  if (raw) return knownName(project, kind, raw, names) || current;
  return current ? canonicalName(project, kind, current) : current;
}
