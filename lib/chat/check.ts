/** Verifies that the numbers, dates, and record keys in an answer came from tool results. */

export type Facts = {
  numbers: Set<number>;
  dates: Set<string>;
  looseDates: Set<string>;
  keys: Set<string>;
  names: Set<string>;
};

export type CheckFailure = { kind: "number" | "date" | "record"; text: string };

export function emptyFacts(): Facts {
  return { numbers: new Set(), dates: new Set(), looseDates: new Set(), keys: new Set(), names: new Set() };
}

export function mergeFacts(from: Facts): Facts {
  return { numbers: new Set(from.numbers), dates: new Set(from.dates), looseDates: new Set(from.looseDates), keys: new Set(from.keys), names: new Set(from.names) };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
const DAY = "(\\d{1,2})(?:st|nd|rd|th)?";
const ISO = /\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:T[\d:.]+Z?)?\b/g;
const MONTH_DAY = new RegExp(`\\b${MONTH}\\s+${DAY}(?![\\d%])(?:\\s*,?\\s*(\\d{4})\\b)?`, "gi");
const DAY_MONTH = new RegExp(`\\b${DAY}(?:\\s+of)?[\\s-]+${MONTH}(?![a-z])(?:[\\s,-]+(\\d{4})\\b)?`, "gi");
const MONTH_YEAR = new RegExp(`\\b${MONTH},?\\s+((?:19|20)\\d{2})\\b`, "gi");
const SLASH = /(?<![\w/.])(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?![\w/])/g;
const SHORT_SLASH = /(?<![\w/.])(\d{1,2})\/(\d{1,2})(?![\w/])/g;
const KEYLIKE = /(?<![\w-])(?:[A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)+|[A-Za-z]{1,6}\d+[A-Za-z0-9]*)(?![\w-])/g;
const NUMBER = /(?<![\d.])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?:\s*(%|percent\b))?(?:(st|nd|rd|th)\b)?/g;

const pad = (n: number | string) => String(n).padStart(2, "0");
const monthOf = (word: string) => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;
const norm = (text: string) => text.toLowerCase().replace(/[‐‑]/g, "-").replace(/\s+/g, " ").trim();

type FoundDate = { text: string; options: { y?: number; m: number; d?: number }[] };

function validDay(m: number, d: number) {
  return m >= 1 && m <= 12 && d >= 1 && d <= 31;
}

function takeDates(text: string): { dates: FoundDate[]; rest: string } {
  const dates: FoundDate[] = [];
  const take = (source: string, pattern: RegExp, read: (g: string[]) => FoundDate["options"]) =>
    source.replace(pattern, (...args: string[]) => {
      const options = read(args).filter((o) => (o.d === undefined ? o.m >= 1 && o.m <= 12 : validDay(o.m, o.d)));
      if (options.length === 0) return args[0]!;
      dates.push({ text: args[0]!, options });
      return " \u0000 ";
    });
  let rest = take(text, ISO, (g) => [{ y: +g[1]!, m: +g[2]!, d: +g[3]! }]);
  rest = take(rest, MONTH_DAY, (g) => [{ m: monthOf(g[1]!), d: +g[2]!, y: g[3] ? +g[3] : undefined }]);
  rest = take(rest, DAY_MONTH, (g) => [{ d: +g[1]!, m: monthOf(g[2]!), y: g[3] ? +g[3] : undefined }]);
  rest = take(rest, MONTH_YEAR, (g) => [{ y: +g[2]!, m: monthOf(g[1]!) }]);
  rest = take(rest, SLASH, (g) => {
    if (g[2] === "." && g[4]!.length === 2) return [];
    const y = g[4]!.length === 2 ? 2000 + +g[4]! : +g[4]!;
    return [{ y, m: +g[1]!, d: +g[3]! }, { y, m: +g[3]!, d: +g[1]! }];
  });
  rest = take(rest, SHORT_SLASH, (g) => [{ m: +g[1]!, d: +g[2]! }, { m: +g[2]!, d: +g[1]! }]);
  return { dates, rest };
}

function dateKnown(facts: Facts, o: FoundDate["options"][number]) {
  for (const iso of facts.dates) {
    const [y, m, d] = iso.split("-").map(Number);
    if (o.m === m && (o.d === undefined || o.d === d) && (o.y === undefined || o.y === y)) return true;
  }
  return facts.looseDates.has(looseKey(o)) || (o.d !== undefined && facts.looseDates.has(looseKey({ m: o.m, d: o.d })));
}

function looseKey(o: FoundDate["options"][number]) {
  return `${o.y ?? "*"}-${o.m}-${o.d ?? "*"}`;
}

function addNumber(facts: Facts, value: number) {
  if (Number.isFinite(value)) facts.numbers.add(Math.abs(value));
}

function readNumber(whole: string, fraction = "") {
  return Number(whole.replace(/,/g, "") + fraction);
}

/** Remembers a name so the digits inside it are not read as figures. */
export function addName(facts: Facts, name: unknown) {
  if (typeof name !== "string" || !/\d/.test(name)) return;
  const clean = norm(name);
  if (/^[\d.,\s%-]+$/.test(clean)) return;
  facts.names.add(clean);
  for (const part of clean.split(/\s*[·>/,]\s*|\s+-\s+/)) {
    if (/\d/.test(part) && /[a-z]/.test(part)) facts.names.add(part);
  }
  const words = clean.split(" ");
  words.forEach((word, i) => {
    if (!/\d/.test(word)) return;
    const bare = word.replace(/^[("'#]+|[)"'.,:;]+$/g, "");
    if (/[a-z]/.test(bare)) facts.names.add(bare);
    else {
      const before = words[i - 1];
      if (before && /^[a-z]{2,}$/.test(before) && !STOP.has(before)) facts.names.add(`${before} ${bare}`);
    }
  });
}

// Words that would turn an ordinary count into a name fragment.
const STOP = new Set(["of", "at", "to", "in", "on", "and", "or", "for", "by", "the", "with", "is", "are", "has", "have", "from", "than"]);

/** Collects the figures, dates, keys, and names in one tool result. */
export function addResult(facts: Facts, result: unknown, field = "") {
  if (result === null || result === undefined) return;
  if (Array.isArray(result)) {
    for (const item of result) addResult(facts, item, field);
    return;
  }
  if (typeof result === "object") {
    const record = result as Record<string, unknown>;
    if (record.ok === false) {
      addResult(facts, record.choices, "name");
      addResult(facts, record.tryWith, "name");
      addResult(facts, record.notInThisSource, "name");
      return;
    }
    for (const [key, value] of Object.entries(record)) if (key !== "resultId") addResult(facts, value, key);
    return;
  }
  if (typeof result === "number") return addNumber(facts, result);
  if (typeof result !== "string") return;
  if (field === "key" || field === "keys" || field === "missingKeys") {
    addKey(facts, result);
    return;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(result)) {
    facts.dates.add(result);
    return;
  }
  addName(facts, result);
}

function addKey(facts: Facts, key: string) {
  const clean = norm(key);
  if (!clean) return;
  facts.keys.add(clean);
  if (/^\d+$/.test(clean)) addNumber(facts, Number(clean));
}

/** Numbers, dates, and keys the person typed may be repeated. */
export function addTyped(facts: Facts, text: string) {
  const { dates, rest } = takeDates(text);
  for (const date of dates) {
    for (const o of date.options) {
      if (o.y !== undefined && o.d !== undefined) facts.dates.add(`${o.y}-${pad(o.m)}-${pad(o.d)}`);
      else facts.looseDates.add(looseKey(o));
    }
  }
  for (const match of rest.matchAll(KEYLIKE)) if (/\d/.test(match[0])) facts.keys.add(norm(match[0]));
  for (const match of rest.matchAll(NUMBER)) addNumber(facts, readNumber(match[1]!, match[2]));
}

function escape(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mask(text: string, known: Iterable<string>) {
  let out = text;
  const lower = () => out.toLowerCase();
  const sorted = [...known].filter((item) => /\d/.test(item) && !/^\d+$/.test(item)).sort((a, b) => b.length - a.length);
  let hay = lower();
  for (const item of sorted) {
    if (!hay.includes(item)) continue;
    out = out.replace(new RegExp(`(?<![a-z0-9])${escape(item)}(?![a-z0-9])`, "gi"), " \u0000 ");
    hay = lower();
  }
  return out;
}

function dropListMarkers(text: string) {
  const markers = [...text.matchAll(/^[ \t]*(\d{1,2})[.)][ \t]+/gm)].map((m) => Number(m[1]));
  if (markers.length < 2 || !markers.every((n, i) => n === i + 1)) return text;
  return text.replace(/^[ \t]*\d{1,2}[.)][ \t]+/gm, "");
}

export function checkText(text: string, facts: Facts): CheckFailure[] {
  const failures: CheckFailure[] = [];
  let body = dropListMarkers(text).replace(/[‐‑]/g, "-").replace(/[ \t\u00a0\u202f]+/g, " ");
  body = mask(body, facts.keys);
  // A name that is itself a date must not hide that date.
  body = mask(body, [...facts.names].filter((name) => takeDates(name).dates.every((d) => d.text.length < name.length)));
  const { dates, rest } = takeDates(body);
  for (const date of dates) {
    if (date.options.some((o) => dateKnown(facts, o))) continue;
    const fraction = /^(\d+)\/(\d+)$/.exec(date.text);
    if (fraction && facts.numbers.has(+fraction[1]!) && facts.numbers.has(+fraction[2]!)) continue;
    failures.push({ kind: "date", text: date.text.trim() });
  }
  const years = new Set([...facts.dates].map((iso) => Number(iso.slice(0, 4))));
  const remaining = rest.replace(KEYLIKE, (token) => {
    if (!/\d/.test(token)) return token;
    failures.push({ kind: "record", text: token });
    return " ";
  });
  for (const match of remaining.matchAll(NUMBER)) {
    const value = readNumber(match[1]!, match[2]);
    if (facts.numbers.has(value)) continue;
    if (!match[2] && !match[3] && /^\d{4}$/.test(match[1]!) && years.has(value)) continue;
    failures.push({ kind: "number", text: match[0].trim() });
  }
  return failures;
}

export function describeFailures(failures: CheckFailure[]) {
  const label = { number: "number", date: "date", record: "record key" };
  return [...new Set(failures.map((f) => `${label[f.kind]} "${f.text}"`))].join(", ");
}

/** Splits an answer into sentences and lines so failed ones can be dropped. */
export function splitParts(text: string): string[] {
  const parts: string[] = [];
  for (const line of text.split(/\n+/)) {
    const guarded = line.replace(/\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|No|e\.g|i\.e|approx|vs)\./gi, "$1\u0001");
    for (const piece of guarded.split(/(?<=[.!?]["')\]]?)\s+(?=[A-Z0-9"'(\[])/)) {
      const part = piece.replace(/\u0001/g, ".").trim();
      if (part) parts.push(part);
    }
  }
  return parts;
}
