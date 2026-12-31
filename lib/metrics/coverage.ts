import { folded } from "./names";
import { alikePairs } from "../name-match";
import type { Project } from "../types";
import type { AbsentName, AlikeNames, MissingValue, NameFilter, Ranking } from "./types";

const includes = (filter: NameFilter) => (filter.include?.length ?? 0) > 0;

/** Counts rows that match every other filter and have no value for one filtered field. */
export function missingValues<R>(
  rows: R[],
  fields: { field: string; filter: NameFilter; blank: (row: R) => boolean }[],
  passes: (row: R, skip: string) => boolean,
): MissingValue[] {
  const out: MissingValue[] = [];
  for (const { field, filter, blank } of fields) {
    if (!includes(filter)) continue;
    const pool = rows.filter((row) => passes(row, field));
    const count = pool.filter(blank).length;
    if (count) out.push({ field, count, outOf: pool.length });
  }
  return out;
}

const words = (name: string) => folded(name).split(/[^a-z0-9]+/).filter(Boolean);

/** Names in one source that contain, or are contained in, the requested name as whole words. */
export function relatedNames(name: string, present: string[]) {
  const want = words(name);
  if (!want.length) return [];
  const within = (outer: string[], inner: string[]) =>
    inner.length > 0 && inner.some((w) => /[a-z]{3}/.test(w)) && ` ${outer.join(" ")} `.includes(` ${inner.join(" ")} `);
  return present.filter((other) => {
    const have = words(other);
    return folded(other) !== folded(name) && (within(have, want) || within(want, have));
  }).sort((a, b) => a.localeCompare(b));
}

export function absentNames(field: string, filter: NameFilter, values: Iterable<string>): AbsentName[] {
  if (!includes(filter)) return [];
  const present = new Map<string, string>();
  for (const value of values) if (value && value.trim()) present.set(folded(value), value.trim());
  const all = [...present.values()];
  return filter.include!.filter((name) => !present.has(folded(name))).map((name) => ({ field, name, related: relatedNames(name, all) }));
}

/** Pairs of company or trade names in these rows that look like one and are still counted apart. */
export function alikeIn(projects: Project[], rows: { projectId: string; company?: string; trade?: string }[], kinds: ("company" | "trade")[]): AlikeNames[] {
  const out: AlikeNames[] = [];
  for (const project of projects) {
    const mine = rows.filter((row) => row.projectId === project.id);
    for (const kind of kinds) {
      for (const names of alikePairs(project, kind, mine.map((row) => (kind === "company" ? row.company : row.trade) ?? ""))) {
        if (!out.some((item) => item.kind === kind && item.names[0] === names[0] && item.names[1] === names[1])) out.push({ kind, names });
      }
    }
  }
  return out;
}

/** Leaders of an ordered, complete list, including ties. */
export function rankingOf<T>(by: string, ordered: T[], label: (item: T) => string, value: (item: T) => unknown): Ranking | undefined {
  if (!ordered.length) return undefined;
  const top = value(ordered[0]!);
  return { by, leaders: ordered.filter((item) => value(item) === top).map(label), considered: ordered.length };
}

/** Keeps only the extras that have content. */
export function extras<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v && !(Array.isArray(v) && v.length === 0))) as Partial<T>;
}
