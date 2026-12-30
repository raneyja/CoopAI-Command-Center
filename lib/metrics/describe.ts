import type { Project } from "../types";
import { acceptedSources, categoryNames, companyNames, placeNames, tradeNames } from "./names";
import type { ProjectDescription } from "./types";

export function describeProjects(projects: Project[]): ProjectDescription {
  return {
    projects: projects.map((project) => ({ id: project.id, name: project.name })),
    sources: acceptedSources(projects),
    places: placeNames(projects).sort((a, b) => a.localeCompare(b)),
    trades: tradeNames(projects).sort((a, b) => a.localeCompare(b)),
    companies: companyNames(projects).sort((a, b) => a.localeCompare(b)),
    categories: categoryNames(projects).sort((a, b) => a.localeCompare(b)),
  };
}
