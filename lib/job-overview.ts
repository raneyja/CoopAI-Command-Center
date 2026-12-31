import { longDate } from "./import";
import { summarizePlaces } from "./locations";
import { sourceStateLabel } from "./quality";
import { listedSources, sortSources, type SourceRow } from "./sources";
import { timeZoneLabel } from "./setup";
import type { Project } from "./types";

export type JobList = {
  id: "locations" | "trades" | "companies";
  label: string;
  summary: string;
  href: string;
};

export type JobSource = SourceRow & {
  exportLabel: string;
  status: string;
};

export type JobOverviewData = {
  owner: string;
  timeZone: string;
  places: string;
  review: string;
  reviewCount: number;
  lists: JobList[];
  sources: JobSource[];
  emptySources: string;
};

export function reviewFact(count: number) {
  if (count === 0) return "None";
  return count === 1 ? "1 source" : `${count} sources`;
}

function countLine(count: number, one: string, many: string) {
  if (count === 0) return "None yet";
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

/** Facts, job lists, and accepted sources for the General settings page. */
export function jobOverview(project: Project, today: string): JobOverviewData {
  const sources = sortSources(listedSources(project.datasets ?? [], today), "top").map((row) => ({
    ...row,
    exportLabel: longDate(row.exportDate),
    status: sourceStateLabel(row.state),
  }));
  const reviewCount = sources.filter((row) => row.state === "review").length;
  return {
    owner: project.owner || "—",
    timeZone: timeZoneLabel(project.timeZone),
    places: summarizePlaces(project),
    review: reviewFact(reviewCount),
    reviewCount,
    lists: [
      {
        id: "locations",
        label: "Locations",
        summary: summarizePlaces(project),
        href: `/projects/${project.id}/settings/locations`,
      },
      {
        id: "trades",
        label: "Trades",
        summary: countLine(project.trades.length, "trade", "trades"),
        href: `/projects/${project.id}/settings/trades`,
      },
      {
        id: "companies",
        label: "Companies",
        summary: countLine(project.companies.length, "company", "companies"),
        href: `/projects/${project.id}/settings/companies`,
      },
    ],
    sources,
    emptySources: "No files accepted yet.",
  };
}
