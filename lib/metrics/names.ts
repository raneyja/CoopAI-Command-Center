import { locationUnconfirmed } from "../locations";
import { placeOptions } from "../import";
import type { Dataset, ImportRecord, ImportVersion, PresetId, Project } from "../types";
import type { AppliedFilters, MetricError, NameFilter, RecordSource, SourceInfo } from "./types";
import { RECORD_SOURCES } from "./types";

export function folded(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

export function error(code: MetricError["code"], filter: string, name: string, choices: string[]): MetricError {
  return { ok: false, code, filter, name, choices: [...new Set(choices.filter(Boolean))].sort((a, b) => a.localeCompare(b)) };
}

export function emptyFilters(): AppliedFilters {
  return {
    sources: [],
    status: {},
    places: {},
    trades: {},
    companies: {},
    categories: {},
    projects: {},
    overdue: null,
    daysOpenGreaterThan: null,
    groupBy: "",
    sort: "",
    limit: null,
    critical: null,
    atRisk: null,
    pace: "",
  };
}

export function currentVersion(dataset: Dataset): ImportVersion | undefined {
  return dataset.versions.find((item) => item.current);
}

export function sourceCalculations(preset: PresetId | ""): string[] {
  if (preset === "procore-rfi" || preset === "procore-punch" || preset === "acc-issues" || preset === "cxalloy-issues") {
    return ["count", "list", "group", "trend", "records-by-key"];
  }
  if (preset === "doxel-progress") return ["progress"];
  if (preset === "p6-schedule") return ["finish", "activities", "critical-path", "at-risk"];
  return [];
}

export function acceptedSources(projects: Project[]): SourceInfo[] {
  const sources: SourceInfo[] = [];
  for (const project of projects) {
    for (const dataset of project.datasets) {
      const version = currentVersion(dataset);
      if (!version) continue;
      sources.push({
        projectId: project.id,
        projectName: project.name,
        datasetId: dataset.id,
        preset: dataset.preset,
        name: dataset.name,
        asOf: version.exportDate,
        calculations: sourceCalculations(dataset.preset),
      });
    }
  }
  return sources;
}

export function isRecordSource(value: string): value is RecordSource {
  return (RECORD_SOURCES as readonly string[]).includes(value);
}

export function recordSourceChoices(projects: Project[]): string[] {
  return [...new Set(acceptedSources(projects).map((item) => item.preset).filter(isRecordSource))];
}

export function placeNames(projects: Project[]): string[] {
  return [...new Set(projects.flatMap((project) => project.locations.map((place) => place.name)).filter(Boolean))];
}

export function tradeNames(projects: Project[]): string[] {
  return [...new Set(projects.flatMap((project) => [
    ...project.trades,
    ...project.datasets.flatMap((dataset) => {
      const version = currentVersion(dataset);
      return version ? version.records.flatMap((record) => [record.trade || "", record.tradeRaw || ""]) : [];
    }),
  ]).filter((name) => name && name.toLowerCase() !== "overall"))];
}

export function companyNames(projects: Project[]): string[] {
  return [...new Set(projects.flatMap((project) => [
    ...project.companies,
    ...project.datasets.flatMap((dataset) => {
      const version = currentVersion(dataset);
      return version ? version.records.map((record) => record.company || "") : [];
    }),
  ]).filter(Boolean))];
}

export function categoryNames(projects: Project[]): string[] {
  return [...new Set(projects.flatMap((project) =>
    project.datasets.flatMap((dataset) => {
      if (dataset.preset !== "doxel-progress") return [];
      const version = currentVersion(dataset);
      return version ? version.records.map((record) => (record.category || "").trim()).filter((name) => name && name.toLowerCase() !== "all") : [];
    }),
  ))];
}

export function projectNames(projects: Project[]): string[] {
  return projects.map((project) => project.name);
}

export function progressPlaceNames(projects: Project[]): string[] {
  const names = new Set(placeNames(projects));
  for (const project of projects) {
    for (const dataset of project.datasets) {
      if (dataset.preset !== "doxel-progress") continue;
      const version = currentVersion(dataset);
      if (!version) continue;
      for (const record of version.records) {
        const floor = (record.floorRaw || "").trim();
        const zone = (record.zoneRaw || "").trim();
        if (floor && !rollupPlace(floor)) names.add(floor);
        if (zone && !rollupPlace(zone)) names.add(zone);
      }
    }
  }
  return [...names];
}

export function rollupPlace(raw: string) {
  const key = raw.trim().toLowerCase();
  return key === "" || key === "all";
}

export function resolveNames(filter: NameFilter, choices: string[], field: string): MetricError | NameFilter {
  const known = new Map(choices.map((name) => [folded(name), name]));
  const resolve = (names: string[] | undefined) => {
    if (!names?.length) return [] as string[];
    const resolved: string[] = [];
    for (const name of names) {
      const hit = known.get(folded(name));
      if (!hit) return error("unknown-name", field, name, choices);
      resolved.push(hit);
    }
    return resolved;
  };
  const include = resolve(filter.include);
  if (!Array.isArray(include)) return include;
  const exclude = resolve(filter.exclude);
  if (!Array.isArray(exclude)) return exclude;
  return {
    include: include.length ? include : undefined,
    exclude: exclude.length ? exclude : undefined,
  };
}

export function nameAllowed(value: string, filter: NameFilter) {
  const key = folded(value);
  if (filter.include?.length && !filter.include.some((name) => folded(name) === key)) return false;
  if (filter.exclude?.some((name) => folded(name) === key)) return false;
  return true;
}

export function daysBetween(from: string, to: string) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86400000);
}

export function sourceName(preset: PresetId, datasetName: string) {
  if (preset === "procore-rfi" || preset === "procore-punch") return "Procore";
  if (preset === "acc-issues") return "ACC";
  if (preset === "cxalloy-issues") return "CxAlloy";
  if (preset === "doxel-progress") return "Doxel";
  return datasetName;
}

export function sourceColor(preset: PresetId) {
  if (preset === "procore-rfi" || preset === "procore-punch") return "#F2A36B";
  if (preset === "acc-issues") return "#E98BB4";
  if (preset === "cxalloy-issues") return "#5EC8B8";
  return "#9A9A96";
}

export function placeLabelMap(project: Project) {
  return new Map(placeOptions(project).map((place) => [place.id, place.label]));
}

function placePathNames(locations: Project["locations"], id: string) {
  const byId = new Map(locations.map((place) => [place.id, place]));
  const names: string[] = [];
  const seen = new Set<string>();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    names.push(folded(current.name));
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return names;
}

function underPlace(locations: Project["locations"], id: string, ancestorId: string) {
  if (!id || !ancestorId || id === ancestorId) return false;
  const byId = new Map(locations.map((place) => [place.id, place]));
  const seen = new Set<string>();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    if (current.parentId === ancestorId) return true;
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return false;
}

function nestedPlacePath(projects: Project[], asked: string[]) {
  const wants = asked.map((name) => folded(name)).filter(Boolean);
  if (wants.length < 2) return false;
  return projects.some((project) =>
    project.locations.some((node) => {
      const path = placePathNames(project.locations, node.id);
      return wants.every((want) => path.includes(want));
    }),
  );
}

export function placeFits(
  projects: Project[],
  fact: { projectId: string; place: string; placeId: string; locationRaw: string },
  asked: string,
) {
  const want = folded(asked);
  if (!want) return true;
  if (locationUnconfirmed(fact.locationRaw)) return false;
  if (folded(fact.place) === want) return true;
  const segments = fact.place.split(" · ").map((part) => folded(part));
  if (segments.includes(want)) return true;
  if (folded(fact.locationRaw).split(/ \/ |>|·/).map((part) => folded(part)).includes(want)) return true;
  for (const project of projects) {
    if (project.id !== fact.projectId) continue;
    const nodes = project.locations.filter((place) => folded(place.name) === want);
    if (nodes.some((node) => fact.placeId === node.id || underPlace(project.locations, fact.placeId, node.id))) return true;
  }
  return false;
}

export function placesMatch(
  projects: Project[],
  fact: { projectId: string; place: string; placeId: string; locationRaw: string },
  asked: string[],
) {
  if (asked.length === 0) return true;
  if (asked.length <= 1) return asked.every((place) => placeFits(projects, fact, place));
  if (nestedPlacePath(projects, asked)) return asked.every((place) => placeFits(projects, fact, place));
  return asked.some((place) => placeFits(projects, fact, place));
}

export function placeFilterMatch(
  projects: Project[],
  fact: { projectId: string; place: string; placeId: string; locationRaw: string },
  filter: NameFilter,
) {
  if (filter.include?.length && !placesMatch(projects, fact, filter.include)) return false;
  if (filter.exclude?.some((place) => placeFits(projects, fact, place))) return false;
  return true;
}

export function asOfLine(dates: string[]) {
  const unique = [...new Set(dates.filter(Boolean))].sort();
  if (unique.length === 1) return unique[0] ?? "";
  if (unique.length > 1) return "Each row uses its own export date";
  return "";
}

export function tradeName(record: ImportRecord) {
  return (record.trade || record.tradeRaw || "").trim();
}

/** Labels each mapped place with the path down to its ancestor at one level of the location tree. */
export function levelLabels(projects: Project[], level: string) {
  const labels = new Map<string, string>();
  for (const project of projects) {
    const byId = new Map(project.locations.map((place) => [place.id, place]));
    const paths = placeLabelMap(project);
    for (const place of project.locations) {
      let current: typeof place | undefined = place;
      const seen = new Set<string>();
      while (current && !seen.has(current.id)) {
        seen.add(current.id);
        if (current.rank.toLowerCase() === level) {
          labels.set(`${project.id}:${place.id}`, paths.get(current.id) ?? current.name);
          break;
        }
        current = current.parentId ? byId.get(current.parentId) : undefined;
      }
    }
  }
  return (row: { projectId: string; placeId: string }) => labels.get(`${row.projectId}:${row.placeId}`) ?? "";
}

export function ballNames(projects: Project[]): string[] {
  return [...new Set(projects.flatMap((project) =>
    project.datasets.flatMap((dataset) => (isRecordSource(dataset.preset) ? currentVersion(dataset)?.records ?? [] : []).map((record) => (record.ball || "").trim())),
  ).filter(Boolean))];
}
