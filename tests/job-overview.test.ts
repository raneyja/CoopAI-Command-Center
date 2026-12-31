import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JobOverview } from "../components/JobOverview";
import { factsNotListedBelow, jobOverview, reviewFact } from "../lib/job-overview";
import { listedSources } from "../lib/sources";
import type { Dataset, ImportRecord, ImportVersion, Project, Rank } from "../lib/types";

const banned = ["catalog", "lookup", "partial", "register", "field", "publication", "not established"];

function record(patch: Partial<ImportRecord> = {}): ImportRecord {
  return {
    key: "1",
    title: "Item",
    statusRaw: "Open",
    meaning: "open",
    locationRaw: "Bay 1",
    placeId: "bay",
    tradeRaw: "",
    trade: null,
    companyRaw: "",
    company: null,
    ball: "",
    due: null,
    dueRaw: "",
    created: null,
    createdRaw: "",
    closed: null,
    closedRaw: "",
    conflicts: [],
    originals: [],
    ...patch,
  };
}

function version(patch: Partial<ImportVersion> = {}): ImportVersion {
  return {
    id: "v1",
    exportDate: "2026-12-20",
    acceptedAt: "2026-12-20T18:00:00.000Z",
    acceptedBy: "Ada",
    fileName: "issues.csv",
    label: "",
    current: true,
    records: [record()],
    ...patch,
  };
}

function dataset(id: string, name: string, versions: ImportVersion[]): Dataset {
  return {
    id,
    name,
    preset: "",
    dateOrder: "mdy",
    columns: [],
    places: [],
    statuses: [],
    trades: [],
    companies: [],
    versions,
    rejections: [],
  };
}

function project(patch: Partial<Project> = {}): Project {
  const ranks: Rank[] = ["Building", "Level"];
  return {
    id: "yard",
    name: "West yard",
    owner: "Riley Chen",
    timeZone: "America/Denver",
    structureId: "building-level",
    ranks,
    locations: [
      { id: "b", name: "Plant", rank: "Building", parentId: null },
      { id: "l", name: "Level 1", rank: "Level", parentId: "b" },
    ],
    members: [],
    trades: ["Mechanical", "Controls"],
    companies: ["Northline"],
    questions: [],
    datasets: [],
    dashboards: [],
    draft: null,
    ...patch,
  };
}

function shown(overview: ReturnType<typeof jobOverview>, canManage: boolean) {
  return renderToStaticMarkup(
    createElement(JobOverview, {
      projectId: "yard",
      overview,
      canManage,
      projectForm: createElement("p", null, canManage ? "Save" : "An admin changes this project."),
      deleteForm: createElement("button", null, "Delete this project"),
    }),
  );
}

test("a job with no files says so, and empty lists stay empty", () => {
  const overview = jobOverview(
    project({
      owner: "",
      locations: [],
      trades: [],
      companies: [],
      datasets: [],
    }),
    "2026-12-31",
  );
  assert.equal(overview.owner, "—");
  assert.equal(overview.timeZone, "Mountain (US)");
  assert.deepEqual(
    overview.facts.map((fact) => [fact.label, fact.value]),
    [
      ["Owner", "—"],
      ["Time zone", "Mountain (US)"],
      ["Needs review", "None"],
    ],
  );
  assert.equal(overview.review, "None");
  assert.equal(overview.reviewCount, 0);
  assert.deepEqual(
    overview.lists.map((item) => item.summary),
    ["No places yet", "None yet", "None yet"],
  );
  assert.equal(overview.sources.length, 0);
  assert.equal(overview.emptySources, "No files accepted yet.");
  const html = shown(overview, true);
  assert.match(html, /No files accepted yet/);
  assert.match(html, /Manage sources/);
  assert.equal(html.includes("No sources connected"), false);
  assert.equal(html.includes('job-k">Places'), false);
  assert.match(html, /Locations/);
  assert.match(html, /No places yet/);
  for (const word of banned) assert.equal(html.toLowerCase().includes(word), false, html);
});

test("accepted files keep the same status the Sources page uses", () => {
  const current = dataset("issues", "Yard issues", [version()]);
  const stale = dataset("punch", "Yard punch", [
    version({ id: "v2", exportDate: "2026-11-01", acceptedAt: "2026-11-02T18:00:00.000Z" }),
  ]);
  const review = dataset("progress", "Yard progress", [
    version({
      id: "v3",
      records: [record({ locationRaw: "Bay 9", placeId: null })],
    }),
  ]);
  const job = project({ datasets: [current, stale, review] });
  const rows = listedSources(job.datasets, "2026-12-31");
  assert.equal(rows.find((row) => row.id === "issues")?.state, "current");
  assert.equal(rows.find((row) => row.id === "punch")?.state, "old");
  assert.equal(rows.find((row) => row.id === "progress")?.state, "review");

  const overview = jobOverview(job, "2026-12-31");
  assert.equal(overview.owner, "Riley Chen");
  assert.deepEqual(
    overview.facts.map((fact) => [fact.label, fact.value]),
    [
      ["Owner", "Riley Chen"],
      ["Time zone", "Mountain (US)"],
      ["Needs review", "1 source"],
    ],
  );
  assert.equal(overview.review, "1 source");
  assert.equal(overview.reviewCount, 1);
  assert.deepEqual(
    overview.lists.map((item) => item.summary),
    ["1 building · 1 level", "2 trades", "1 company"],
  );
  assert.deepEqual(
    overview.sources.map((row) => [row.name, row.exportLabel, row.status]),
    [
      ["Yard progress", "Dec 20, 2026", "Needs review"],
      ["Yard issues", "Dec 20, 2026", "Current"],
      ["Yard punch", "Nov 1, 2026", "21 days old"],
    ],
  );
  const html = shown(overview, true);
  assert.match(html, /Yard issues/);
  assert.match(html, /Dec 20, 2026/);
  assert.match(html, /Needs review/);
  assert.match(html, /21 days old/);
  assert.match(html, /Current/);
  assert.match(html, /Delete this project/);
  assert.equal(html.includes("No sources connected"), false);
  assert.equal(html.includes('job-k">Places'), false);
  assert.match(html, /job-k">Owner/);
  assert.match(html, /job-k">Time zone/);
  assert.match(html, /job-k">Needs review/);
  assert.match(html, /Locations/);
  assert.match(html, /1 building · 1 level/);
});

test("review count uses the same source status, including a shell with no rows loaded", () => {
  const shell = dataset("shell", "Shell issues", [
    version({ records: [], recordCount: 4, needsReview: true, exportDate: "2026-12-28" }),
  ]);
  const overview = jobOverview(project({ datasets: [shell] }), "2026-12-31");
  assert.equal(overview.sources[0]?.state, "review");
  assert.equal(overview.review, "1 source");
  assert.equal(reviewFact(0), "None");
  assert.equal(reviewFact(3), "3 sources");
});

test("a non-admin sees the job and does not get Delete", () => {
  const overview = jobOverview(project({ datasets: [dataset("issues", "Yard issues", [version()])] }), "2026-12-31");
  const html = shown(overview, false);
  assert.match(html, /An admin changes this project/);
  assert.match(html, /Yard issues/);
  assert.equal(html.includes("Delete this project"), false);
  assert.equal(html.includes('job-k">Places'), false);
  assert.match(html, /job-k">Owner/);
  assert.match(html, /Locations/);
});

test("the facts strip leaves out a summary the same page already lists", () => {
  const overview = jobOverview(project(), "2026-12-31");
  assert.deepEqual(
    factsNotListedBelow(
      [
        { id: "owner", label: "Owner", value: overview.owner },
        { id: "places", label: "Places", value: overview.lists[0]!.summary },
        { id: "review", label: "Needs review", value: overview.review },
      ],
      overview.lists,
    ).map((fact) => fact.label),
    ["Owner", "Needs review"],
  );
  const css = readFileSync("app/globals.css", "utf8");
  assert.match(css, /\.job-facts \{[\s\S]*?grid-template-columns: repeat\(auto-fit, minmax\(9rem, 1fr\)\)/);
  assert.equal(css.includes("repeat(4, minmax(0, 1fr))"), false);
  const page = readFileSync("components/JobOverview.tsx", "utf8");
  assert.equal(page.includes(">Places<"), false);
  const locations = readFileSync("app/projects/[id]/settings/locations/page.tsx", "utf8");
  const trades = readFileSync("app/projects/[id]/settings/trades/page.tsx", "utf8");
  const companies = readFileSync("app/projects/[id]/settings/companies/page.tsx", "utf8");
  const sources = readFileSync("app/projects/[id]/sources/page.tsx", "utf8");
  for (const text of [locations, trades, companies, sources]) {
    assert.equal(text.includes("job-facts"), false);
  }
});

test("General settings reads listed sources and keeps Delete out of the project form", () => {
  const page = readFileSync("app/projects/[id]/settings/page.tsx", "utf8");
  const sources = readFileSync("app/projects/[id]/sources/page.tsx", "utf8");
  assert.match(page, /jobOverview/);
  assert.match(page, /listedSources|jobOverview/);
  assert.match(sources, /listedSources/);
  assert.equal(page.includes("No sources connected"), false);
  assert.equal(page.includes("Needs review"), false);
  const updateAt = page.indexOf("action={updateProject}");
  const deleteAt = page.indexOf("action={deleteProject}");
  const overviewAt = page.indexOf("<JobOverview");
  assert.ok(updateAt > 0 && deleteAt > updateAt);
  assert.ok(overviewAt > 0);
  assert.ok(page.indexOf("projectForm") < page.indexOf("deleteForm"));
  assert.match(page, /confirm/);
  assert.match(page, /role === "admin"/);
});
