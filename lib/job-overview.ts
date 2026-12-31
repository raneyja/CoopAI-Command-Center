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

export type JobFact = {
  id: "owner" | "timeZone" | "places" | "review";
  label: string;
  value: string;
  warn?: boolean;
};

export type JobSource = SourceRow & {
  exportLabel: string;
  status: string;
};

export type JobOverviewData = {
  owner: string;
  timeZone: string;
  facts: JobFact[];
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

/** A summary strip keeps a fact only when the same page does not already list that summary. */
export function factsNotListedBelow(facts: JobFact[], lists: JobList[]) {
  const listed = new Set(lists.map((item) => item.summary));
  return facts.filter((fact) => !listed.has(fact.value));
}

/** Facts, job lists, and accepted sources for the General settings page. */
export function jobOverview(project: Project, today: string): JobOverviewData {
  const sources = sortSources(listedSources(project.datasets ?? [], today), "top").map((row) => ({
    ...row,
    exportLabel: longDate(row.exportDate),
    status: sourceStateLabel(row.state),
  }));
  const reviewCount = sources.filter((row) => row.state === "review").length;
  const owner = project.owner || "—";
  const timeZone = timeZoneLabel(project.timeZone);
  const review = reviewFact(reviewCount);
  const lists: JobList[] = [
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
  ];
  return {
    owner,
    timeZone,
    facts: factsNotListedBelow(
      [
        { id: "owner", label: "Owner", value: owner },
        { id: "timeZone", label: "Time zone", value: timeZone },
        { id: "places", label: "Places", value: summarizePlaces(project) },
        { id: "review", label: "Needs review", value: review, warn: reviewCount > 0 },
      ],
      lists,
    ),
    review,
    reviewCount,
    lists,
    sources,
    emptySources: "No files accepted yet.",
  };
}
