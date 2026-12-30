import type { Project } from "../types";
import { acceptedSources, ballNames, categoryNames, companyNames, placeNames, progressPlaceNames, tradeNames } from "./names";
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
