import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { answerChat } from "../lib/chat/loop";
import { columnsFor } from "../lib/import";
import { looksAlike, settingsNameRows } from "../lib/name-match";
import { importSuggestions } from "../lib/name-suggest";
import { queryProgress, queryRecords } from "../lib/metrics";
import type { ImportDraft, Person, Project } from "../lib/types";
import { loadDemo } from "./load-demo";
import { call, mockModel, say } from "./mock-model";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

process.env.COOPAI_STORE = path.join(mkdtempSync(path.join(tmpdir(), "coopai-names-")), "store.json");
delete process.env.OPENAI_API_KEY;

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const S = "production";

function draft(preset: ImportDraft["preset"], name: string, headers: string[], rows: string[][], exportDate: string): ImportDraft {
  return { datasetName: name, preset, fileName: `${name}.csv`, sheetName: "CSV", exportDate, dateOrder: "mdy", headers, rows, columns: columnsFor(headers, null, preset), valuesConfirmed: false, places: [], statuses: [], trades: [], companies: [] };
}

const HEAD = ["#", "Title", "Status", "Location", "Trade", "Assignee Company", "Due Date", "Date Created"];
const punch = (name: string, place: string, rows: [string, string, string][], date: string) =>
  draft("procore-punch", name, HEAD, rows.map(([n, trade, company]) => [n, `Item ${n}`, "Work Required", place, trade, company, "12/01/2026", "11/01/2026"]), date);

async function projectWith(store: typeof import("../lib/store"), name: string, companies: string[], trades: string[]) {
  await onCustomer(ada);
  const created = await store.createProjectRecord(S, { name, structureId: "hall", copyFromId: "", person: ada });
  assert.ok(created.ok);
  if (!created.ok) throw new Error("create");
  for (const company of companies) assert.ok((await store.addProjectName(S, ada, created.id, "companies", company)).ok);
  for (const trade of trades) assert.ok((await store.addProjectName(S, ada, created.id, "trades", trade)).ok);
  return created.id;
}

async function accept(store: typeof import("../lib/store"), id: string, file: ImportDraft) {
  assert.ok((await keepOldImport(ada, id), await store.beginImport(S, ada, id, file)).ok, file.datasetName);
  const label = file.preset === "acc-issues" ? { scope: "full" } : { oneTrade: true };
  assert.ok((await store.acceptImport(S, ada, id, label)).ok, file.datasetName);
}

const byCompany = async (store: typeof import("../lib/store"), id: string) => {
  const project = (await store.projectFor(S, id, ada))!;
  const r = queryRecords([project], { sources: ["procore-punch"], groupBy: "company" });
  assert.ok(r.ok);
  return { project, groups: Object.fromEntries(r.groups.map((g) => [g.label, g.count])), alike: r.alikeNames ?? [] };
};

test("small differences look alike and different names do not", () => {
  for (const [a, b] of [["Voltex Electric", "Voltex Electrical"], ["Voltex Electric, LLC", "voltex  electric"], ["Summit Interior", "Summit Interiors"], ["Nortline Mechanical", "Northline Mechanical"], ["Redline Fire Protection Inc.", "Redline Fire Protection"]]) {
    assert.equal(looksAlike(a!, b!), true, `${a} / ${b}`);
  }
  for (const [a, b] of [["Mechanical Pipe", "Mechanical Duct"], ["Area 1", "Area 2"], ["North Co", "Northstar Co"], ["Voltex Electric", "Voltex"]]) {
    assert.equal(looksAlike(a!, b!), false, `${a} / ${b}`);
  }
});

test("the demo suggests a near-duplicate company, and confirming combines counts everywhere", async () => {
  const store = await import("../lib/store");
  const demo = await loadDemo();
  const id = demo.id;
  assert.ok((await store.addProjectName(S, ada, id, "companies", "Voltex Electric")).ok);
  await accept(store, id, punch("Site punch", "Hall A", [["S1", "Electrical", "Voltex Electric"], ["S2", "Electrical", "Voltex Electric"]], "2026-12-01"));

  // A later file from another source spells it differently. Nothing is matched until a person confirms.
  const rfi = draft("procore-rfi", "Site RFIs", ["Number", "Subject", "Status", "Responsible Contractor Id", "Due Date"], [["R1", "Panel", "Open", "Voltex Electrical", "12/10/2026"]], "2026-12-02");
  assert.ok((await keepOldImport(ada, id), await store.beginImport(S, ada, id, rfi)).ok);
  let project = (await store.projectShell(S, id, ada))!;
  assert.deepEqual(importSuggestions(project).filter((s) => s.kind === "company"), [{ kind: "company", raw: "Voltex Electrical", to: "Voltex Electric" }]);
  assert.ok((await store.acceptImport(S, ada, id)).ok);
  let r = queryRecords([(await store.projectFor(S, id, ada))!], { sources: ["procore-rfi"] });
  assert.ok(r.ok && r.rows[0]!.company === "");

  // Put the second spelling on the project as its own company, as an unmatched import would leave it.
  assert.ok((await store.addProjectName(S, ada, id, "companies", "Voltex Electrical")).ok);
  await accept(store, id, punch("Roof punch", "Hall B", [["T1", "Electrical", "Voltex Electrical"]], "2026-12-03"));
  let seen = await byCompany(store, id);
  const electric = seen.groups["Voltex Electric"]!;
  assert.ok(electric >= 2);
  assert.equal(seen.groups["Voltex Electrical"], 1);
  assert.deepEqual(seen.alike, [{ kind: "company", names: ["Voltex Electric", "Voltex Electrical"] }]);

  // The chat says so and asks, and does not add the counts together.
  const mock = mockModel(
    call("query_records", { sources: ["procore-punch"], groupBy: "company" }),
    say("The punch items are counted by company.\nUses: r1"),
  );
  const answer = await answerChat([seen.project], "Which company has the most punch items?", [], mock);
  assert.match(`${answer.lead} ${answer.rest}`, /Voltex Electric and Voltex Electrical may be the same company.*Settings, then Companies/);

  assert.ok((await store.decideNameMatch(S, ada, id, { kind: "company", raw: "Voltex Electrical", to: "Voltex Electric", keep: true })).ok);
  seen = await byCompany(store, id);
  assert.equal(seen.groups["Voltex Electric"], electric + 1);
  assert.equal(seen.groups["Voltex Electrical"], undefined);
  assert.deepEqual(seen.alike, []);
  assert.equal(seen.project.companies.includes("Voltex Electrical"), false);
  // The earlier RFI, accepted before the match, picks it up too.
  r = queryRecords([seen.project], { sources: ["procore-rfi"] });
  assert.ok(r.ok && r.rows.find((row) => row.key === "R1")!.company === "Voltex Electric");

  // A later file from a third source with either spelling counts under the kept name.
  const acc = draft("acc-issues", "Site issues", ["ID", "Title", "Status", "Company", "Due date", "Created on"], [["A1", "Conduit", "Open", "VOLTEX ELECTRICAL", "12/10/2026", "12/01/2026"]], "2026-12-04");
  await accept(store, id, acc);
  r = queryRecords([(await store.projectFor(S, id, ada))!], { sources: ["acc-issues"] });
  assert.ok(r.ok && r.rows.find((row) => row.key === "A1")!.company === "Voltex Electric");

  // Undo splits them again.
  assert.ok((await store.undoNameMatch(S, ada, id, "company", "Voltex Electrical")).ok);
  seen = await byCompany(store, id);
  assert.equal(seen.groups["Voltex Electric"], electric);
  assert.equal(seen.groups["Voltex Electrical"], 1);
  project = seen.project;
  assert.ok(project.companies.includes("Voltex Electrical"));
});

test("a second project keeps a rejected suggestion separate and never merges look-alike trades unasked", async () => {
  const store = await import("../lib/store");
  const id = await projectWith(store, "Ridge Clinic", ["North Co"], ["Plumbing", "Plumbng", "Mechanical Pipe", "Mechanical Duct"]);
  const first = punch("Clinic punch", "Wing C", [["1", "Plumbing", "North Co"], ["2", "Plumbng", "North Co."], ["3", "Mechanical Pipe", "North Co"], ["4", "Mechanical Duct", "North Co"]], "2026-12-15");
  assert.ok((await keepOldImport(ada, id), await store.beginImport(S, ada, id, first)).ok);
  let project = (await store.projectShell(S, id, ada))!;
  const offered = importSuggestions(project).map((s) => `${s.kind}:${s.raw}>${s.to}`).sort();
  assert.deepEqual(offered, ["company:North Co.>North Co", "trade:Plumbng>Plumbing"]);
  assert.ok((await store.acceptImport(S, ada, id)).ok);

  // Similar spellings that are different trades are not merged without confirmation.
  let full = (await store.projectFor(S, id, ada))! as Project;
  let trades = queryRecords([full], { sources: ["procore-punch"], groupBy: "trade" });
  assert.ok(trades.ok);
  assert.deepEqual(trades.groups.map((g) => g.label).sort(), ["Mechanical Duct", "Mechanical Pipe", "Plumbing", "Plumbng"]);
  assert.deepEqual(trades.alikeNames, [{ kind: "trade", names: ["Plumbing", "Plumbng"] }]);

  // Keeping them separate is remembered, and the suggestion does not come back.
  assert.ok((await store.decideNameMatch(S, ada, id, { kind: "trade", raw: "Plumbng", to: "Plumbing", keep: false })).ok);
  assert.ok((await store.decideNameMatch(S, ada, id, { kind: "company", raw: "North Co.", to: "North Co", keep: false })).ok);
  const second = punch("Clinic punch 2", "Wing D", [["5", "Plumbng", "North Co."]], "2026-12-16");
  assert.ok((await keepOldImport(ada, id), await store.beginImport(S, ada, id, second)).ok);
  project = (await store.projectShell(S, id, ada))!;
  assert.deepEqual(importSuggestions(project), []);
  assert.ok((await store.cancelImport(S, ada, id)).ok);
  await accept(store, id, punch("Clinic punch 2", "Wing D", [["5", "Plumbng", "North Co."]], "2026-12-16"));
  full = (await store.projectFor(S, id, ada))!;
  trades = queryRecords([full], { sources: ["procore-punch"], groupBy: "trade" });
  assert.ok(trades.ok);
  assert.equal(trades.groups.find((g) => g.label === "Plumbing")!.count, 1);
  assert.equal(trades.alikeNames, undefined);
  const companies = queryRecords([full], { sources: ["procore-punch"], companies: ["North Co"] });
  assert.ok(companies.ok && companies.total === 3);
  const apart = queryRecords([full], { sources: ["procore-punch"], groupBy: "company" });
  assert.ok(apart.ok && apart.groups.find((g) => g.label === "North Co")!.count === 3);

  // Confirming the trade match combines it, including progress rows read by the trade in the file.
  assert.ok((await store.decideNameMatch(S, ada, id, { kind: "trade", raw: "Plumbng", to: "Plumbing", keep: true })).ok);
  full = (await store.projectFor(S, id, ada))!;
  trades = queryRecords([full], { sources: ["procore-punch"], trades: ["Plumbing"] });
  assert.ok(trades.ok && trades.total === 3);
  const progress = draft("doxel-progress", "Clinic progress", ["report_date", "trade", "progress_category_name", "floor_name", "zone_name", "quantity_installed", "quantity_total", "unit", "percent_complete", "planned_percent_complete", "ahead_behind_days"], [
    ["15 Dec 2026", "Plumbng", "All", "All", "All", "40", "100", "LF", "0.4", "1", "-20"],
  ], "2026-12-15");
  await accept(store, id, progress);
  const rows = queryProgress([(await store.projectFor(S, id, ada))!], { trades: ["Plumbing"] });
  assert.ok(rows.ok && rows.total === 1);
});

test("a viewer cannot decide a match", async () => {
  const store = await import("../lib/store");
  const id = await projectWith(store, "Viewer job", ["North Co", "North Co."], []);
  const { addStandard } = await import("./on-customer");
  const viewer: Person = { sub: "user:vic", email: "vic@example.com", name: "Vic" };
  await addStandard(ada, viewer, id);
  const result = await store.decideNameMatch(S, viewer, id, { kind: "company", raw: "North Co.", to: "North Co", keep: true });
  assert.equal(result.ok, false);
});

test("the Companies page offers the match for two look-alike names already on a project", async () => {
  const store = await import("../lib/store");
  const id = await projectWith(store, "Look-alike job", ["Northline Mechanical", "Voltex Electric", "Voltex Electrical"], []);
  const project = (await store.projectShell(S, id, ada))!;
  const rows = settingsNameRows(project, "company");
  const electric = rows.findIndex((row) => row.name === "Voltex Electric");
  const electrical = rows.findIndex((row) => row.name === "Voltex Electrical");
  assert.equal(electrical, electric + 1);
  assert.equal(rows[electrical]!.looksLike, "Voltex Electric");
  assert.equal(rows[electric]!.looksLike, "");
  const page = readFileSync("app/projects/[id]/settings/companies/page.tsx", "utf8");
  const list = readFileSync("components/NameList.tsx", "utf8");
  assert.match(page, /NameList/);
  assert.match(list, /Looks like/);
  assert.match(list, /Same company/);
  assert.match(list, /Keep separate/);
  assert.doesNotMatch(page, /Names that look the same/);
});

test("a ranking does not name a winner while look-alike companies could change who leads", async () => {
  const store = await import("../lib/store");
  const id = await projectWith(store, "Ranking job", ["Northline Mechanical", "Voltex Electric", "Voltex Electrical"], ["Electrical"]);
  await accept(store, id, punch("Rank punch", "Hall A", [
    ["1", "Electrical", "Northline Mechanical"],
    ["2", "Electrical", "Northline Mechanical"],
    ["3", "Electrical", "Northline Mechanical"],
    ["4", "Electrical", "Voltex Electric"],
    ["5", "Electrical", "Voltex Electric"],
    ["6", "Electrical", "Voltex Electrical"],
    ["7", "Electrical", "Voltex Electrical"],
  ], "2026-12-15"));
  const project = (await store.projectFor(S, id, ada))!;
  const ranked = queryRecords([project], { sources: ["procore-punch"], groupBy: "company" });
  assert.ok(ranked.ok);
  assert.equal(ranked.groups[0]!.label, "Northline Mechanical");
  assert.equal(ranked.groups.find((group) => group.label === "Voltex Electric")!.count + ranked.groups.find((group) => group.label === "Voltex Electrical")!.count, 4);
  const answer = await answerChat([project], "Which company has the most punch items?", [], mockModel(
    call("query_records", { sources: ["procore-punch"], groupBy: "company" }),
    say("Northline Mechanical has the most punch items with 3.\nUses: r1"),
    say("Northline Mechanical has the most punch items with 3.\nUses: r1"),
  ));
  const text = `${answer.lead} ${answer.rest}`;
  assert.match(text, /Voltex Electric and Voltex Electrical may be the same company/);
  assert.match(text, /Settings, then Companies/);
  assert.doesNotMatch(text, /Northline Mechanical has the most/);
  assert.doesNotMatch(text, /\b7\b/);
  assert.doesNotMatch(text, /couldn't be confirmed/);
  assert.equal(answer.visual, "none");
});
