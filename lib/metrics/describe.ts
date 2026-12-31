import type { ImportRecord, Project } from "../types";
import { acceptedSources, ballNames, categoryNames, companyNames, placeNames, progressPlaceNames, tradeNames, tradeName, currentVersion, isRecordSource } from "./names";
import type { ProjectDescription } from "./types";
import { PLACE_LEVELS } from "./validate";

export function describeProjects(projects: Project[]): ProjectDescription {
  return {
    projects: projects.map((project) => ({ id: project.id, name: project.name })),
    sources: acceptedSources(projects),
    places: placeNames(projects).sort((a, b) => a.localeCompare(b)),
    trades: tradeNames(projects).sort((a, b) => a.localeCompare(b)),
    companies: companyNames(projects).sort((a, b) => a.localeCompare(b)),
    categories: categoryNames(projects).sort((a, b) => a.localeCompare(b)),
    ball: ballNames(projects).sort((a, b) => a.localeCompare(b)),
    progressPlaces: progressPlaceNames(projects).sort((a, b) => a.localeCompare(b)),
    placeLevels: PLACE_LEVELS.filter((level) => projects.some((project) => project.locations.some((place) => place.rank.toLowerCase() === level))),
  };
}

function sourceTrade(preset: string, record: ImportRecord) {
  if (preset === "doxel-progress") return tradeName(record);
  if (preset === "p6-schedule") return (record.trade || record.tradeRaw || "").trim();
  return record.trade || "";
}

/** The names each source actually carries. */
export function namesBySource(projects: Project[]) {
  const out = new Map<string, { trades: Set<string>; companies: Set<string>; ball: Set<string> }>();
  for (const project of projects) {
    for (const dataset of project.datasets) {
      const version = currentVersion(dataset);
      if (!version || !dataset.preset) continue;
      const held = out.get(dataset.preset) ?? { trades: new Set(), companies: new Set(), ball: new Set() };
      out.set(dataset.preset, held);
      for (const record of version.records) {
        const trade = sourceTrade(dataset.preset, record);
        if (trade && trade.toLowerCase() !== "overall") held.trades.add(trade);
        if (!isRecordSource(dataset.preset)) continue;
        if (record.company) held.companies.add(record.company);
        if (record.ball?.trim()) held.ball.add(record.ball.trim());
      }
    }
  }
  const sorted = (set: Set<string>) => [...set].sort((a, b) => a.localeCompare(b));
  return Object.fromEntries([...out].map(([preset, h]) => [preset, { trades: sorted(h.trades), companies: sorted(h.companies), ball: sorted(h.ball) }]));
}
