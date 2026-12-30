export function applyLimit<T>(items: T[], limit: number | null | undefined) {
  if (!limit) return { shown: items, leftOut: 0 };
  return { shown: items.slice(0, limit), leftOut: Math.max(0, items.length - limit) };
}

export function applyGroupLimit<T>(
  groups: T[],
  limit: number | null | undefined,
  countOf: (item: T) => number,
) {
  if (!limit) return { shown: groups, groupsLeftOut: 0, rowsLeftOut: 0 };
  const shown = groups.slice(0, limit);
  const left = groups.slice(limit);
  return {
    shown,
    groupsLeftOut: left.length,
    rowsLeftOut: left.reduce((sum, item) => sum + countOf(item), 0),
  };
}
