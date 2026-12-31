import type { Dataset, ImportRecord, ImportVersion, Project } from "../types";
import {
  acceptedSources,
  asOfLine,
  categoryNames,
  currentVersion,
  emptyFilters,
  error,
  folded,
  nameAllowed,
  progressPlaceNames,
  projectNames,
  resolveNames,
  rollupPlace,
  tradeName,
  tradeNames,
} from "./names";
import type { MetricError, MetricResult, NameFilter, ProgressQuery, ProgressResult, ProgressRow } from "./types";
import {
  PROGRESS_GROUPINGS,
  PROGRESS_QUERY_FIELDS,
  PROGRESS_SORTS,
  checkChoice,
  checkLimit,
  checkNameFilter,
  unknownFields,
} from "./validate";
import { applyGroupLimit, applyLimit } from "./limit";
import { absentNames, alikeIn, extras, rankingOf } from "./coverage";

type CaptureRow = {
  project: Project;
  dataset: Dataset;
  version: ImportVersion;
  record: ImportRecord;
};

export function queryProgress(projects: Project[], query: ProgressQuery = {}): MetricResult<ProgressResult> {
  const extra = unknownFields(query, PROGRESS_QUERY_FIELDS);
  if (extra) return extra;

  const captures = latestCaptures(projects);
  if (captures.length === 0) {
    return error("missing-source", "sources", "doxel-progress", acceptedSources(projects).map((item) => item.preset));
  }

  const trades = named(checkNameFilter(query.trades, "trades"), tradeNames(projects), "trades");
  if ("ok" in trades) return trades;
  const places = named(checkNameFilter(query.places, "places"), progressPlaceNames(projects), "places");
  if ("ok" in places) return places;
  const categories = named(checkNameFilter(query.categories, "categories"), categoryNames(projects), "categories");
  if ("ok" in categories) return categories;
  const namedProjects = named(checkNameFilter(query.projects, "projects"), projectNames(projects), "projects");
  if ("ok" in namedProjects) return namedProjects;

  const groupBy = checkChoice(query.groupBy, "groupBy", PROGRESS_GROUPINGS);
  if (typeof groupBy !== "string") return groupBy;
  const pace = checkChoice(query.pace, "pace", ["behind", "ahead"]);
  if (typeof pace !== "string") return pace;
  const sort = checkChoice(query.sort, "sort", PROGRESS_SORTS);
  if (typeof sort !== "string") return sort;
  const limit = checkLimit(query.limit);
  if (limit && typeof limit === "object") return limit;

  const filters = emptyFilters();
  filters.sources = ["doxel-progress"];
  filters.trades = trades;
  filters.places = places;
  filters.categories = categories;
  filters.projects = namedProjects;
  filters.groupBy = groupBy;
  filters.sort = sort;
  filters.limit = limit ?? null;
  filters.pace = pace;

  const inProjects = captures.filter((row) => nameAllowed(row.project.name, namedProjects));
  const scoped = inProjects.filter((row) => rowFits(row, trades, places, categories, inProjects));
  let rows: ProgressRow[];
  let single = false;
  if (groupBy) {
    rows = groupedRows(scoped, groupBy, trades, places, categories);
  } else {
    const found = scopeRows(scoped, trades, places, categories);
    rows = found.rows;
    single = found.single;
  }

  const absent = [
    ...absentNames("trades", trades, inProjects.map((row) => tradeName(row.record))),
    ...absentNames("places", places, inProjects.flatMap((row) => [row.record.floorRaw || "", row.record.zoneRaw || ""]).filter((name) => !rollupPlace(name))),
  ];
  if (rows.length === 0) {
    if (inProjects.length === 0) return error("missing-source", "sources", "doxel-progress", acceptedSources(projects).map((item) => item.preset));
    return { ...noData(inProjects, trades, places, categories), ...extras({ absentNames: absent }) };
  }

  const missing = missingRequested(rows, trades, places, categories, groupBy);
  if (pace === "behind") rows = rows.filter((row) => (row.days ?? 0) < 0);
  if (pace === "ahead") rows = rows.filter((row) => (row.days ?? 0) > 0);
  rows = sortProgress(rows, sort || (groupBy ? "behind" : ""));
  const total = rows.length;
  const order = sort || (groupBy ? "behind" : "");
  const ranking = order && order !== "label"
    ? rankingOf(order, rows, (row) => row.label, (row) => (order.startsWith("percent") ? row.installedPct : order === "close" ? Math.abs(row.days ?? 9999) : row.days))
    : undefined;
  const limitedRows = applyLimit(rows, limit ?? null);
  const limitedGroups = groupBy
    ? applyGroupLimit(rows, limit ?? null, () => 1)
    : { shown: rows, groupsLeftOut: 0, rowsLeftOut: 0 };
  const shown = groupBy ? limitedGroups.shown : limitedRows.shown;
  const used = acceptedSources(projects).filter((item) => item.preset === "doxel-progress" && nameAllowed(item.projectName, namedProjects));

  return {
    ok: true,
    rows: shown,
    total,
    keys: shown.map((row) => row.key).filter(Boolean),
    sources: used,
    asOf: asOfLine(rows.map((row) => row.reportDate).concat(scoped.map((row) => row.record.reportDate || ""))),
    filters,
    sourceDates: latestDates(scoped.length ? scoped : inProjects),
    single: pace ? total === 1 : single,
    missing,
    leftOut: groupBy ? 0 : limitedRows.leftOut,
    groupsLeftOut: limitedGroups.groupsLeftOut,
    rowsInGroupsLeftOut: limitedGroups.rowsLeftOut,
    ...extras({ absentNames: absent, ranking, alikeNames: alikeIn(projects, inProjects.map((row) => ({ projectId: row.project.id, trade: tradeName(row.record) })), ["trade"]) }),
  };
}

function named(filter: MetricError | NameFilter, choices: string[], field: string) {
  if ("ok" in filter) return filter;
  return resolveNames(filter, choices, field);
}

function noData(
  captures: CaptureRow[],
  trades: NameFilter,
  places: NameFilter,
  categories: NameFilter,
): MetricError {
  const available = availableScope(captures, trades, places, categories);
  return error("no-data", "progress", "", available);
}

function availableScope(captures: CaptureRow[], trades: NameFilter, places: NameFilter, categories: NameFilter) {
  const scoped = captures.filter((row) => rowFits(row, trades, places, categories, captures));
  const groupings = PROGRESS_GROUPINGS.filter((groupBy) => groupedRows(scoped, groupBy, trades, places, categories).length > 0);
  const cats = [...new Set(scoped.map((row) => (row.record.category || "").trim()).filter((name) => name && name.toLowerCase() !== "all"))];
  return [...groupings, ...cats];
}

function missingRequested(rows: ProgressRow[], trades: NameFilter, places: NameFilter, categories: NameFilter, groupBy: string) {
  const missing: string[] = [];
  const labels = new Set(rows.flatMap((row) => [row.label, row.trade, row.place, row.category, row.projectName].map((item) => folded(item))));
  const asked = [
    ...(trades.include ?? []),
    ...(places.include ?? []),
    ...(categories.include ?? []),
  ];
  for (const name of asked) {
    if (![...labels].some((label) => label === folded(name) || label.startsWith(`${folded(name)} ·`))) missing.push(name);
  }
  if (groupBy && asked.length === 0) {
    return missing;
  }
  return missing;
}

function latestCaptures(projects: Project[]): CaptureRow[] {
  const rows: CaptureRow[] = [];
  for (const project of projects) {
    for (const dataset of project.datasets) {
      if (dataset.preset !== "doxel-progress") continue;
      const version = currentVersion(dataset);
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

function scopeRows(
  captures: CaptureRow[],
  trades: NameFilter,
  places: NameFilter,
  categories: NameFilter,
): { rows: ProgressRow[]; single: boolean } {
  const trade = trades.include?.length === 1 ? trades.include[0] : "";
  const place = places.include?.length === 1 ? places.include[0] : "";
  const category = categories.include?.length === 1 ? categories.include[0] : "";

  if ((trades.include?.length ?? 0) > 1 || (places.include?.length ?? 0) > 1 || (categories.include?.length ?? 0) > 1) {
    const names = (trades.include?.length ?? 0) > 1 ? trades.include! : (places.include?.length ?? 0) > 1 ? places.include! : categories.include!;
    const rows = names.flatMap((name) => {
      const next = scopeRows(
        captures,
        trades.include?.includes(name) ? { include: [name], exclude: trades.exclude } : trades,
        places.include?.includes(name) ? { include: [name], exclude: places.exclude } : places,
        categories.include?.includes(name) ? { include: [name], exclude: categories.exclude } : categories,
      );
      return next.rows;
    });
    return { rows, single: false };
  }

  if (place) {
    const placed = captures.filter((row) => placeRows(row.record, place, trade, category));
    if (placed.length === 1 && !mixedUnits(placed.map((row) => row.record))) {
      return { rows: [toProgress(placed[0], place)], single: true };
    }
    return oneTotal(captures, trades, places, categories);
  }

  if (!trade && !category) {
    if (!hasNameFilter(trades) && !hasNameFilter(places) && !hasNameFilter(categories)) {
      const overalls = projectOveralls(captures);
      return { rows: overalls.map((row) => toProgress(row, row.project.name)), single: overalls.length === 1 };
    }
    return oneTotal(captures, trades, places, categories);
  }

  const grain = captures.filter((row) => {
    if (category) return categoryGrainRow(row.record, trade, category);
    return sameGrain(row.record, trade, "");
  });
  if (grain.length === 1) return { rows: [toProgress(grain[0], trade || category)], single: true };
  return oneTotal(captures, trades, places, categories);
}

function groupedRows(
  captures: CaptureRow[],
  groupBy: string,
  trades: NameFilter,
  places: NameFilter,
  categories: NameFilter,
) {
  if (groupBy === "project") {
    if (!hasNameFilter(trades) && !hasNameFilter(places) && !hasNameFilter(categories)) {
      return projectOveralls(captures).map((row) => toProgress(row, row.project.name));
    }
    const byProject = new Map<string, CaptureRow[]>();
    for (const row of captures) {
      const list = byProject.get(row.project.id) ?? [];
      list.push(row);
      byProject.set(row.project.id, list);
    }
    return [...byProject.values()].flatMap((rows) => oneTotal(rows, trades, places, categories).rows.map((row) => ({ ...row, label: row.projectName })));
  }
  const place = places.include?.length === 1 ? places.include[0] ?? "" : "";
  const trade = trades.include?.length === 1 ? trades.include[0] ?? "" : "";
  const category = categories.include?.length === 1 ? categories.include[0] ?? "" : "";
  const scoped = captures.filter((row) => {
    if (trade && tradeName(row.record).toLowerCase() !== trade.toLowerCase()) return false;
    if (category && (row.record.category || "").toLowerCase() !== category.toLowerCase()) return false;
    if (place && !placeHit(row.record, place)) return false;
    if (places.include && places.include.length > 1 && !places.include.some((name) => placeHit(row.record, name))) return false;
    if (trades.include && trades.include.length > 1 && !trades.include.some((name) => folded(tradeName(row.record)) === folded(name))) return false;
    if (categories.include && categories.include.length > 1 && !categories.include.some((name) => folded(row.record.category || "") === folded(name))) return false;
    return true;
  });
  const multi = new Set(scoped.map((row) => row.project.id)).size > 1;
  const label = (name: string, row: CaptureRow) => (multi ? `${name} · ${row.project.name}` : name);
  if (groupBy === "trade") return uniqueProgress(scoped.filter((row) => tradeRollup(row.record, place, category)), (row) => label(tradeName(row.record), row));
  if (groupBy === "category") return uniqueProgress(scoped.filter((row) => categoryRollup(row.record, place, trade)), (row) => label((row.record.category || "").trim(), row));
  if (groupBy === "detail") {
    const detail = scoped.filter((row) => !tradeAll(row.record) && !categoryAll(row.record) && !rollupPlace(row.record.floorRaw || "") && rollupPlace(row.record.zoneRaw || ""));
    return uniqueProgress(detail, (row) => label([trade ? "" : tradeName(row.record), category ? "" : (row.record.category || "").trim(), (row.record.floorRaw || "").trim()].filter(Boolean).join(" · "), row));
  }
  const kind = groupBy === "zone" ? "zone" : groupBy === "floor" ? "floor" : "place";
  return uniqueProgress(scoped.filter((row) => placeRollup(row.record, trade, category, kind)), (row) => label(placeLabel(row.record, kind), row));
}

function hasNameFilter(filter: NameFilter) {
  return Boolean(filter.include?.length || filter.exclude?.length);
}

function tradeAll(record: ImportRecord) {
  const trade = tradeName(record);
  return !trade || trade.toLowerCase() === "overall";
}

function categoryAll(record: ImportRecord) {
  const category = (record.category || "").trim();
  return !category || category.toLowerCase() === "all";
}

function placeAll(record: ImportRecord) {
  return rollupPlace(record.floorRaw || "") && rollupPlace(record.zoneRaw || "");
}

function rowFits(
  row: CaptureRow,
  trades: NameFilter,
  places: NameFilter,
  categories: NameFilter,
  captures: CaptureRow[],
) {
  const record = row.record;
  if (trades.exclude?.length && (tradeAll(record) || trades.exclude.some((name) => folded(tradeName(record)) === folded(name)))) return false;
  if (trades.include?.length && (tradeAll(record) || !trades.include.some((name) => folded(tradeName(record)) === folded(name)))) return false;
  if (categories.exclude?.length && (categoryAll(record) || categories.exclude.some((name) => folded(record.category || "") === folded(name)))) return false;
  if (categories.include?.length && (categoryAll(record) || !categories.include.some((name) => folded(record.category || "") === folded(name)))) return false;
  if (places.exclude?.some((name) => placeAll(record) || placeHit(record, name) || floorContains(record, name, captures, row.project.id))) return false;
  if (places.include?.length && (placeAll(record) || !places.include.some((name) => placeHit(record, name)))) return false;
  return true;
}

function floorContains(record: ImportRecord, place: string, captures: CaptureRow[], projectId: string) {
  const floor = (record.floorRaw || "").trim();
  const zone = (record.zoneRaw || "").trim();
  if (floor.toLowerCase() === place.toLowerCase() && !rollupPlace(zone)) return true;
  if (!rollupPlace(zone) || rollupPlace(floor)) return false;
  return captures.some((item) =>
    item.project.id === projectId
    && folded(item.record.floorRaw || "") === folded(floor)
    && folded(item.record.zoneRaw || "") === folded(place)
    && !rollupPlace(item.record.zoneRaw || ""),
  );
}

function oneTotal(
  captures: CaptureRow[],
  trades: NameFilter,
  places: NameFilter,
  categories: NameFilter,
): { rows: ProgressRow[]; single: boolean } {
  const totals = captures.filter((row) => scopeTotal(row.record, trades, places, categories));
  if (totals.length !== 1 || mixedUnits(totals.map((row) => row.record))) return { rows: [], single: false };
  const row = totals[0]!;
  const label = places.include?.length === 1
    ? places.include[0]!
    : trades.include?.length === 1
      ? trades.include[0]!
      : categories.include?.length === 1
        ? categories.include[0]!
        : !categoryAll(row.record)
          ? (row.record.category || "").trim()
          : tradeAll(row.record)
            ? row.project.name
            : tradeName(row.record);
  return { rows: [toProgress(row, label)], single: true };
}

function scopeTotal(
  record: ImportRecord,
  trades: NameFilter,
  places: NameFilter,
  categories: NameFilter,
) {
  if (categories.include?.length === 1) {
    if ((record.category || "").toLowerCase() !== categories.include[0]!.toLowerCase()) return false;
  } else if (categories.exclude?.length) {
    if (categoryAll(record) || categories.exclude.some((name) => folded(record.category || "") === folded(name))) return false;
  } else if (!categoryAll(record)) return false;

  if (trades.include?.length === 1) {
    if (tradeName(record).toLowerCase() !== trades.include[0]!.toLowerCase()) return false;
  } else if (trades.include?.length || trades.exclude?.length) {
    if (tradeAll(record)) return false;
  } else if (!tradeAll(record)) return false;

  if (places.include?.length === 1) return placeRows(record, places.include[0]!, trades.include?.length === 1 ? trades.include[0]! : "", categories.include?.length === 1 ? categories.include[0]! : "");
  if (places.include?.length || places.exclude?.length) {
    const floor = (record.floorRaw || "").trim();
    const zone = (record.zoneRaw || "").trim();
    return !rollupPlace(floor) && rollupPlace(zone);
  }
  return placeAll(record);
}

function uniqueProgress(rows: CaptureRow[], labelOf: (row: CaptureRow) => string) {
  const groups = new Map<string, CaptureRow[]>();
  for (const row of rows) {
    const label = labelOf(row);
    const bare = label.split(" · ")[0] ?? label;
    if (!label || bare.toLowerCase() === "overall" || rollupPlace(bare) || bare.toLowerCase() === "all") continue;
    const list = groups.get(label) ?? [];
    list.push(row);
    groups.set(label, list);
  }
  const found: ProgressRow[] = [];
  for (const [label, list] of groups) {
    if (list.length !== 1 || mixedUnits(list.map((row) => row.record))) continue;
    found.push(toProgress(list[0], label));
  }
  return found;
}

function toProgress(row: CaptureRow, label: string): ProgressRow {
  const installed = row.record.total ? (row.record.installed ?? 0) / row.record.total : null;
  return {
    projectId: row.project.id,
    projectName: row.project.name,
    datasetId: row.dataset.id,
    key: row.record.key,
    label,
    trade: tradeName(row.record),
    place: placeLabel(row.record, "place") || (row.record.floorRaw || "").trim(),
    category: (row.record.category || "").trim(),
    installed: row.record.installed ?? null,
    total: row.record.total ?? null,
    unit: row.record.unit ?? "",
    installedPct: installed === null ? null : Math.round(installed * 1000) / 10,
    plannedPct: row.record.planned === null || row.record.planned === undefined ? null : Math.round(row.record.planned * 1000) / 10,
    days: row.record.aheadBehind ?? null,
    reportDate: row.record.reportDate || "",
    source: row.dataset.name || "Doxel progress",
  };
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

function sortProgress(rows: ProgressRow[], sort: string) {
  const copy = [...rows];
  if (sort === "percent") return copy.sort((a, b) => (a.installedPct ?? 101) - (b.installedPct ?? 101) || a.label.localeCompare(b.label));
  if (sort === "percentHigh") return copy.sort((a, b) => (b.installedPct ?? -1) - (a.installedPct ?? -1) || a.label.localeCompare(b.label));
  if (sort === "ahead") return copy.sort((a, b) => (b.days ?? -9999) - (a.days ?? -9999) || a.label.localeCompare(b.label));
  if (sort === "close") return copy.sort((a, b) => Math.abs(a.days ?? 9999) - Math.abs(b.days ?? 9999) || a.label.localeCompare(b.label));
  if (sort === "label") return copy.sort((a, b) => a.label.localeCompare(b.label));
  if (sort === "behind") return copy.sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999) || a.label.localeCompare(b.label));
  return copy;
}

function latestDates(rows: CaptureRow[]) {
  const out: Record<string, string> = {};
  for (const { dataset, record } of rows) {
    if (record.reportDate && record.reportDate > (out[dataset.id] ?? "")) out[dataset.id] = record.reportDate;
  }
  return out;
}
