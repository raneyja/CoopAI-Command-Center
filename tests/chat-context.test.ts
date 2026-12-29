import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { answerFromPlans, followUpAnswer, isListFollowUp, planFromQuestion, usesLocalAnswer, type Answer, type Plan } from "../lib/answer";
import { answerFor } from "../lib/answer-model";
import { lastRealAnswer, resolveFollowUp, workingSubject, type ChatTurn } from "../lib/chat-context";
import { splitClauses } from "../lib/progress-answer";
import { columnsFor } from "../lib/import";
import { readTable } from "../lib/sheet";
import type { ImportDraft, LocationNode, Person, Project } from "../lib/types";
import { onCustomer } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-chat-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const fixtures = path.join(process.cwd(), "tests/fixtures");
const doxelFile = "/cursor/stores/bc-82df29ec-8c4f-4126-a3a5-efef9e087ac4/uploads/historical-progress.csv";
const punchFile = "/cursor/stores/bc-82df29ec-8c4f-4126-a3a5-efef9e087ac4/uploads/punch_list (3).csv";
const rfiFile = "/cursor/stores/bc-82df29ec-8c4f-4126-a3a5-efef9e087ac4/uploads/rfi_list (2).csv";

function plan(text: string, over: Partial<Plan>): Plan {
  return {
    text,
    ask: "count",
    meaning: "any",
    overdue: false,
    olderThanDays: null,
    limit: null,
    sort: "count",
    source: "",
    place: "",
    trade: "",
    company: "",
    project: "",
    groupBy: "",
    missing: "",
    ...over,
  };
}

function draftFromTable(preset: ImportDraft["preset"], name: string, fileName: string, table: { sheetName: string; headers: string[]; rows: string[][]; exportDate?: string }, exportDate: string): ImportDraft {
  return {
    datasetName: name,
    preset,
    fileName,
    sheetName: table.sheetName,
    exportDate: table.exportDate || exportDate,
    dateOrder: "mdy",
    headers: table.headers,
    rows: table.rows,
    columns: columnsFor(table.headers, null, preset),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

function demoTree(): { name: string; rank: LocationNode["rank"]; parent: string }[] {
  return [
    { name: "Data Center Demo 2025", rank: "Building", parent: "" },
    { name: "Hall A", rank: "Hall", parent: "Data Center Demo 2025" },
    { name: "Hall B", rank: "Hall", parent: "Data Center Demo 2025" },
    { name: "CUP", rank: "Hall", parent: "Data Center Demo 2025" },
    { name: "Floor 1", rank: "Level", parent: "Hall A" },
    { name: "Floor 2", rank: "Level", parent: "Hall A" },
    { name: "Floor 1", rank: "Level", parent: "Hall B" },
    { name: "Floor 2", rank: "Level", parent: "Hall B" },
    { name: "Floor 3", rank: "Level", parent: "Hall B" },
    { name: "Roof", rank: "Level", parent: "Hall B" },
    { name: "Underground", rank: "Level", parent: "Hall B" },
    { name: "LVL 1 NE MECH RM", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "LVL 1 NW MECH RM", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "DRY COOLER WEST", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "LVL 2 NE MECH RM", rank: "Zone", parent: "Hall A/Floor 2" },
    { name: "LVL 3 DATA HALL EAST", rank: "Zone", parent: "Hall B/Floor 3" },
    { name: "HIGH ROOF", rank: "Zone", parent: "Hall B/Roof" },
    { name: "UNDERGROUND SITE", rank: "Zone", parent: "Hall B/Underground" },
    { name: "HA-L1-N", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "Zone A2", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "Panel Room", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "HA-L1-S", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "HA-L2-N", rank: "Zone", parent: "Hall A/Floor 2" },
    { name: "HA-L2-S", rank: "Zone", parent: "Hall A/Floor 2" },
    { name: "HB-L1-N", rank: "Zone", parent: "Hall B/Floor 1" },
    { name: "HB-L1-S", rank: "Zone", parent: "Hall B/Floor 1" },
    { name: "HB-L2-N", rank: "Zone", parent: "Hall B/Floor 2" },
    { name: "HB-L2-S", rank: "Zone", parent: "Hall B/Floor 2" },
  ];
}

let demoReady: Promise<Project> | null = null;

async function loadDemo(): Promise<Project> {
  demoReady ??= buildDemo();
  return demoReady;
}

async function buildDemo(): Promise<Project> {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Data Center - Demo Project 1",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error("create");
  const ids = new Map<string, string>();
  for (const place of demoTree()) {
    const parentId = !place.parent
      ? ""
      : place.parent.includes("/")
        ? ids.get(place.parent) ?? ""
        : ids.get(place.parent) ?? "";
    assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: place.name, rank: place.rank, parentId })).ok, true);
    const saved = (await store.projectFor("production", created.id, ada))?.locations.find(
      (item) => item.name === place.name && item.parentId === (parentId || null),
    );
    assert.ok(saved, place.name);
    const key = place.parent.includes("/") ? `${place.parent.split("/").at(-1)}/${place.name}` : place.parent ? `${place.parent}/${place.name}` : place.name;
    ids.set(place.name, saved.id);
    ids.set(key, saved.id);
    if (place.parent) ids.set(`${place.parent}/${place.name}`, saved.id);
  }
  for (const trade of ["Electrical", "Stair", "Device", "Lighting"]) {
    assert.equal((await store.addProjectName("production", ada, created.id, "trades", trade)).ok, true);
  }

  const punchTable = readTable("punch_list.csv", readFileSync(punchFile), "mdy");
  const rfiTable = readTable("rfi_list.csv", readFileSync(rfiFile), "mdy");
  const accTable = readTable("issue-summary.xlsx", readFileSync(path.join(fixtures, "issue-summary.xlsx")), "mdy", "Issues");
  const p6Table = readTable("DataCenterDemo2025_P6_Schedule.xer", readFileSync(path.join(fixtures, "DataCenterDemo2025_P6_Schedule.xer")), "mdy");
  const doxelTable = readTable("historical-progress.csv", readFileSync(doxelFile), "mdy");
  assert.equal("code" in punchTable, false);
  assert.equal("code" in rfiTable, false);
  assert.equal("code" in accTable, false);
  assert.equal("code" in p6Table, false);
  assert.equal("code" in doxelTable, false);
  if ("code" in punchTable || "code" in rfiTable || "code" in accTable || "code" in p6Table || "code" in doxelTable) throw new Error("table");

  const files: ImportDraft[] = [
    draftFromTable("procore-punch", "Procore punch", "punch_list.csv", punchTable, "2026-11-30"),
    draftFromTable("procore-rfi", "Procore RFIs", "rfi_list.csv", rfiTable, "2026-11-30"),
    draftFromTable("acc-issues", "ACC issues", "issue-summary.xlsx", accTable, "2026-11-30"),
    draftFromTable("doxel-progress", "Doxel progress", "historical-progress.csv", doxelTable, "2026-12-06"),
    draftFromTable("p6-schedule", "Primavera P6", "DataCenterDemo2025_P6_Schedule.xer", p6Table, "2026-12-06"),
  ];
  for (const file of files) {
    assert.equal((await store.beginImport("production", ada, created.id, file)).ok, true, file.fileName);
    const accepted = file.preset === "acc-issues"
      ? await store.acceptImport("production", ada, created.id, { scope: "full" })
      : await store.acceptImport("production", ada, created.id);
    assert.equal(accepted.ok, true, file.fileName);
  }
  const project = await store.projectFor("production", created.id, ada);
  assert.ok(project);
  return project;
}

function plansFor(question: string): Plan[] {
  const text = question.toLowerCase();
  if (/\bacc\b/.test(text) || /\bissues\b/.test(text)) {
    return [plan(question, { ask: /\b(show|list)\b/.test(text) ? "list" : "count", meaning: /\bopen\b/.test(text) ? "open" : "any", source: "acc-issues" })];
  }
  if (/\bpunch\b/.test(text)) {
    return [plan(question, { ask: /\b(show|list)\b/.test(text) ? "list" : "count", meaning: /\bopen\b/.test(text) ? "open" : "any", source: "procore-punch" })];
  }
  if (/\brfis?\b/.test(text)) {
    return [plan(question, { ask: /\b(show|list)\b/.test(text) ? "list" : "count", meaning: /\bopen\b/.test(text) ? "open" : "any", source: "procore-rfi" })];
  }
  return [];
}

function ask(project: Project, question: string, turns: ChatTurn[]): Answer {
  if (turns.length && isListFollowUp(question)) {
    const last = turns.at(-1)?.answer;
    const listed = last ? followUpAnswer([project], question, last) : null;
    if (listed) return listed;
  }
  const resolved = resolveFollowUp([project], question, turns);
  return answerFromPlans([project], resolved.question, plansFor(resolved.question));
}

test("chat follow-ups keep the last subject, and a new question starts fresh", async () => {
  const project = await loadDemo();
  const turns: ChatTurn[] = [];
  const step = (question: string) => {
    const answer = ask(project, question, turns);
    turns.push({ question, answer });
    return answer;
  };

  const furthest = step("Which trade is furthest behind?");
  assert.match(furthest.lead, /Stair is furthest behind, 85 days behind, with 31.5% installed/);

  const location = step("What location is stair furthest behind in?");
  assert.match(location.lead, /Stair/);
  assert.match(location.lead, /Floor 1/);
  assert.equal(location.rank[0]?.label, "Floor 1");
  assert.equal(location.rank[1]?.label, "Floor 3");

  const punchThere = step("Are there any punch items open at these locations?");
  const openPunch = answerFromPlans([project], "How many punch items are open?", [plan("How many punch items are open?", { ask: "count", meaning: "open", source: "procore-punch" })]);
  assert.match(openPunch.lead, /^9 punch items are open/);
  assert.match(punchThere.lead, /punch items are open/);
  assert.equal(punchThere.lead.startsWith("9 "), false);
  assert.match(punchThere.lead, /Floor 1/);
  assert.match(punchThere.lead, /Floor 3/);
  const punchRows = [...punchThere.evidence, ...punchThere.list];
  const punchPlaces = punchRows.map((row) => row.place);
  assert.equal(punchPlaces.length > 0, true);
  assert.equal(punchPlaces.every((place) => /Floor 1|Floor 3/.test(place)), true);
  assert.equal(punchRows.some((row) => /Floor 3/.test(row.place)), true);
  assert.equal(punchRows.length, Number(punchThere.lead.match(/^(\d+)/)?.[1] ?? punchRows.length));
  assert.equal(punchThere.lead.startsWith("5 "), true);
  assert.equal(punchRows.some((row) => /spare panel|Panel Room|Zone A2/i.test(`${row.title} ${row.place}`)), false);

  turns.length = 0;
  const acc = step("How many ACC issues are open?");
  assert.match(acc.lead, /^29 ACC issues are open/);
  const shown = step("show them");
  assert.equal(shown.list.length, 29);
  assert.equal(shown.lead, acc.lead);
  const hallB = step("drill down to just the ones in hall b");
  assert.equal(hallB.lead.startsWith("0 "), false);
  assert.match(hallB.lead, /Hall B/);
  assert.match(hallB.lead, /open/);
  assert.equal(/\boverdue\b/.test(hallB.lead), false);
  const hallRows = hallB.list.length ? hallB.list : hallB.evidence;
  assert.equal(hallRows.length > 0, true);
  assert.equal(hallRows.every((row) => /Hall B/.test(row.place)), true);
  assert.equal(hallRows.some((row) => /Hall A/.test(row.place)), false);
  const openHallB = hallRows.length;
  assert.equal(openHallB < 29, true);

  turns.length = 0;
  const about = step("How many ACC issues are open?");
  const hallAsk = step("what about Hall B?");
  assert.match(about.lead, /^29 ACC issues are open/);
  assert.match(hallAsk.lead, /Hall B/);
  assert.equal(hallAsk.lead.startsWith("0 "), false);
  assert.equal(hallAsk.lead.startsWith("29 "), false);

  turns.length = 0;
  const electrical = step("What is Electrical progress?");
  assert.equal(electrical.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");
  const finish = step("What is the finish date?");
  assert.match(finish.lead, /Electrical/);
  assert.equal(finish.lead.includes("The project finishes"), false);
  assert.match(finish.lead, /Oct 29, 2026/);
  const should = step("Is that when electrical should as well?");
  assert.match(should.lead, /Electrical/);
  assert.equal(/should isn't in the files/i.test(`${should.lead} ${should.rest} ${should.gaps.join(" ")}`), false);

  turns.length = 0;
  const path = step("What is on the critical path?");
  assert.equal(path.lead, "16 activities are on the critical path.");
  assert.equal(path.list.length, 16);
  const risk = step("are any of those activities at risk of being delayed?");
  assert.match(risk.lead, /of those 16 critical path activities/);
  assert.equal(risk.lead.includes("2697"), false);
  assert.equal(risk.lead.includes("items are in the current file"), false);
  assert.equal((risk.list.length || 0) < 2697, true);

  turns.length = 0;
  const both = step("Which trade is furthest behind, and how many punch items are open?");
  assert.match(both.lead, /Stair is furthest behind/);
  assert.match(both.rest, /9 punch items are open/);

  const tradeFinish = answerFromPlans([project], "Which trade is furthest behind, and what is the finish date?", []);
  assert.match(tradeFinish.lead, /Stair is furthest behind/);
  assert.match(`${tradeFinish.lead} ${tradeFinish.rest}`, /Stair finishes/);
  assert.equal(/The project finishes Mar 2, 2027/.test(`${tradeFinish.lead} ${tradeFinish.rest}`), false);

  turns.length = 0;
  step("Which trade is furthest behind?");
  const punch = step("How many punch items are open?");
  assert.match(punch.lead, /^9 punch items are open/);
  const punchShown = step("show them");
  assert.equal(punchShown.list.length, 9);
  assert.equal(punchShown.lead, punch.lead);

  const missing = answerFromPlans([project], "Is that when electrical should as well?", [
    plan("Is that when electrical should as well?", { ask: "missing", missing: "should" }),
  ]);
  assert.equal(/should isn't in the files/i.test(`${missing.lead} ${missing.rest} ${missing.gaps.join(" ")}`), false);

  const half = answerFromPlans([project], "Which trade is furthest behind, and how many CxAlloy issues are open?", [
    plan("how many CxAlloy issues are open?", { ask: "count", meaning: "open", source: "cxalloy-issues" }),
  ]);
  assert.match(half.lead, /Stair is furthest behind/);
  assert.match(`${half.rest} ${half.gaps.join(" ")}`, /CxAlloy issues are not in the files/);
});

test("a follow-up keeps every counted record, the last status, and the named place", async () => {
  const project = await loadDemo();
  assert.deepEqual(splitClauses("How many open punch items are in Floor 1 and Floor 3?"), [
    "How many open punch items are in Floor 1 and Floor 3?",
  ]);
  assert.equal(splitClauses("Which trade is furthest behind, and how many punch items are open?").length, 2);
  assert.equal(splitClauses("Open punch in East, and every punch item").length, 2);

  const rewrittenPunch = "How many open punch items are in Floor 1 and Floor 3?";
  const split = answerFromPlans([project], rewrittenPunch, [
    plan("How many open punch items are in Floor 1", { ask: "count", meaning: "open", source: "procore-punch", place: "Floor 1" }),
    plan("Floor 3?", { ask: "count", meaning: "open", source: "procore-punch", place: "Floor 3" }),
  ]);
  const splitRows = [...split.evidence, ...split.list];
  assert.equal(splitRows.some((row) => /Floor 1/.test(row.place)), true);
  assert.equal(splitRows.some((row) => /Floor 3/.test(row.place)), true);
  assert.equal(splitRows.every((row) => /Floor 1|Floor 3/.test(row.place)), true);

  const one = answerFromPlans([project], rewrittenPunch, [planFromQuestion(rewrittenPunch)!]);
  const oneRows = [...one.evidence, ...one.list];
  assert.match(one.lead, /Floor 1/);
  assert.match(one.lead, /Floor 3/);
  assert.equal(oneRows.some((row) => /Floor 3/.test(row.place)), true);
  assert.equal(oneRows.length, Number(one.lead.match(/^(\d+)/)?.[1]));

  const hallAsk = "Show the open ACC issues in Hall B";
  const overdue = answerFromPlans([project], hallAsk, [
    plan(hallAsk, { ask: "list", meaning: "any", overdue: true, source: "acc-issues" }),
  ]);
  assert.match(overdue.lead, /open/);
  assert.match(overdue.lead, /Hall B/);
  assert.equal(/\boverdue\b/.test(overdue.lead), false);
  assert.equal(overdue.list.every((row) => /Hall B/.test(row.place)), true);
  assert.equal(overdue.list.some((row) => /Hall A|CUP/.test(row.place)), false);

  const dropped = answerFromPlans([project], "How many open ACC issues are in Hall B?", [
    plan("How many open ACC issues are in Hall B?", { ask: "count", meaning: "open", source: "acc-issues" }),
  ]);
  assert.match(dropped.lead, /Hall B/);
  assert.equal(dropped.lead.startsWith("29 "), false);
  assert.equal(dropped.evidence.every((row) => /Hall B/.test(row.place)), true);

  const turns: ChatTurn[] = [];
  const first = await answerFor([project], "Which trade is furthest behind?");
  turns.push({ question: first.question, answer: first });
  const location = await answerFor([project], "What location is stair furthest behind in?", turns.map((turn) => turn.question), first, turns);
  turns.push({ question: location.question, answer: location });
  const punchThere = await answerFor([project], "Are there any punch items open at these locations?", turns.map((turn) => turn.question), location, turns);
  const liveRows = [...punchThere.evidence, ...punchThere.list];
  assert.match(punchThere.lead, /Floor 1/);
  assert.match(punchThere.lead, /Floor 3/);
  assert.equal(liveRows.some((row) => /Floor 3/.test(row.place)), true);
  assert.equal(liveRows.length, Number(punchThere.lead.match(/^(\d+)/)?.[1]));
  assert.equal(punchThere.lead.startsWith("5 "), true);

  const acc = answerFromPlans([project], "How many ACC issues are open?", [
    plan("How many ACC issues are open?", { ask: "count", meaning: "open", source: "acc-issues" }),
  ]);
  const shown = followUpAnswer([project], "show them", acc);
  assert.ok(shown);
  const hallTurns: ChatTurn[] = [
    { question: acc.question, answer: acc },
    { question: "show them", answer: shown },
  ];
  const hallB = await answerFor([project], "drill down to just the ones in hall b", hallTurns.map((turn) => turn.question), shown, hallTurns);
  assert.match(hallB.lead, /open/);
  assert.match(hallB.lead, /Hall B/);
  assert.equal(/\boverdue\b/.test(hallB.lead), false);
  const hallRows = hallB.list.length ? hallB.list : hallB.evidence;
  assert.equal(hallRows.every((row) => /Hall B/.test(row.place)), true);
  assert.equal(hallRows.some((row) => /Hall A|CUP/.test(row.place)), false);

  const about = await answerFor([project], "what about Hall B?", [acc.question], acc, [{ question: acc.question, answer: acc }]);
  assert.match(about.lead, /Hall B/);
  assert.equal(about.lead.startsWith("29 "), false);
  assert.equal([...about.evidence, ...about.list].every((row) => /Hall B/.test(row.place)), true);
});

function currentRecords(project: Project, preset: string) {
  const dataset = project.datasets.find((item) => item.preset === preset);
  const version = dataset?.versions.find((item) => item.current);
  return version?.records ?? [];
}

function placePath(project: Project, placeId: string | null | undefined) {
  const byId = new Map(project.locations.map((place) => [place.id, place]));
  const names: string[] = [];
  let current = placeId ? byId.get(placeId) : undefined;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    names.push(current.name);
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return names;
}

function underNamed(project: Project, placeId: string | null | undefined, name: string) {
  return placePath(project, placeId).some((item) => item.toLowerCase() === name.toLowerCase());
}

async function askLive(project: Project, question: string, turns: ChatTurn[]) {
  const answer = await answerFor([project], question, turns.map((turn) => turn.question), turns.at(-1)?.answer, turns);
  turns.push({ question, answer });
  return answer;
}

function rowsOf(answer: Answer) {
  return answer.list.length ? answer.list : answer.evidence;
}

test("fresh follow-ups keep the last subject, apply a new status or nested place, and start fresh on a new question", async () => {
  const project = await loadDemo();
  const acc = currentRecords(project, "acc-issues");
  const punch = currentRecords(project, "procore-punch");
  const openAcc = acc.filter((row) => row.meaning === "open");
  const closedAcc = acc.filter((row) => row.meaning === "closed");
  const accAsOf = project.datasets.find((item) => item.preset === "acc-issues")?.versions.find((item) => item.current)?.exportDate ?? "";
  const overdueAcc = openAcc.filter((row) => row.due && accAsOf && row.due < accAsOf);
  const hallBFloor1 = openAcc.filter((row) => underNamed(project, row.placeId, "Hall B") && underNamed(project, row.placeId, "Floor 1"));
  const hallB = openAcc.filter((row) => underNamed(project, row.placeId, "Hall B"));
  const hallA = openAcc.filter((row) => underNamed(project, row.placeId, "Hall A"));
  const openPunch = punch.filter((row) => row.meaning === "open");
  assert.equal(openAcc.length > 0, true);
  assert.equal(closedAcc.length > 0, true);
  assert.equal(overdueAcc.length > 0, true);
  assert.equal(hallBFloor1.length > 0, true);
  assert.equal(hallBFloor1.length < hallB.length, true);
  assert.equal(project.locations.some((place) => place.name === "Level 3"), false);

  const turns: ChatTurn[] = [];
  const furthest = await askLive(project, "Which trade is furthest behind?", turns);
  assert.match(furthest.lead, /Stair is furthest behind, 85 days behind, with 31.5% installed/);
  const location = await askLive(project, "What location is stair furthest behind in?", turns);
  assert.match(location.lead, /Stair/);
  assert.match(location.lead, /Floor 1/);
  const punchThere = await askLive(project, "Are there any punch items open at these locations?", turns);
  const punchRows = rowsOf(punchThere);
  assert.match(punchThere.lead, /Floor 1/);
  assert.match(punchThere.lead, /Floor 3/);
  assert.equal(punchRows.some((row) => /Floor 3/.test(row.place)), true);
  assert.equal(punchRows.every((row) => /Floor 1|Floor 3/.test(row.place)), true);
  assert.equal(punchRows.length, Number(punchThere.lead.match(/^(\d+)/)?.[1]));
  assert.equal(punchThere.lead.startsWith("5 "), true);

  turns.length = 0;
  const accOpen = await askLive(project, "How many ACC issues are open?", turns);
  assert.equal(accOpen.lead.startsWith(`${openAcc.length} `), true);
  assert.match(accOpen.lead, /ACC issues are open/);
  const shown = await askLive(project, "show them", turns);
  assert.equal(shown.list.length, openAcc.length);
  const hallBAsk = await askLive(project, "drill down to just the ones in hall b", turns);
  assert.match(hallBAsk.lead, /Hall B/);
  assert.equal(hallBAsk.lead.startsWith(`${hallB.length} `), true);
  assert.equal(rowsOf(hallBAsk).every((row) => /Hall B/.test(row.place)), true);
  const hallAAsk = await askLive(project, "same for Hall A", turns);
  assert.match(hallAAsk.lead, /Hall A/);
  assert.equal(hallAAsk.lead.startsWith(`${hallA.length} `), true);
  assert.equal(rowsOf(hallAAsk).every((row) => /Hall A/.test(row.place)), true);
  const hallAShown = await askLive(project, "show them", turns);
  assert.equal(hallAShown.list.length, hallA.length);
  assert.equal(hallAShown.list.every((row) => /Hall A/.test(row.place)), true);

  turns.length = 0;
  await askLive(project, "How many ACC issues are open?", turns);
  const nested = await askLive(project, "what about Hall B Floor 1?", turns);
  assert.match(nested.lead, /Hall B/);
  assert.match(nested.lead, /Floor 1/);
  assert.equal(nested.lead.startsWith(`${hallBFloor1.length} `), true);
  assert.equal(nested.lead.startsWith(`${openAcc.length} `), false);
  const nestedRows = rowsOf(nested);
  assert.equal(nestedRows.length, hallBFloor1.length);
  assert.equal(nestedRows.every((row) => /Hall B/.test(row.place) && /Floor 1/.test(row.place)), true);
  assert.equal(nestedRows.some((row) => /Hall A/.test(row.place)), false);

  turns.length = 0;
  await askLive(project, "How many ACC issues are open?", turns);
  const closed = await askLive(project, "what about closed ones?", turns);
  assert.match(closed.lead, /closed/);
  assert.equal(/\bopen\b/.test(closed.lead), false);
  assert.equal(closed.lead.startsWith(`${closedAcc.length} `), true);
  assert.equal(closed.lead.startsWith(`${openAcc.length} `), false);
  assert.equal(rowsOf(closed).length, closedAcc.length);

  turns.length = 0;
  await askLive(project, "How many ACC issues are open?", turns);
  const missing = await askLive(project, "what about Level 3?", turns);
  assert.equal(missing.lead, "Level 3 is not here.");
  assert.equal(missing.lead.startsWith(`${openAcc.length} `), false);
  assert.equal(/\bACC\b/.test(missing.lead), false);

  turns.length = 0;
  const stair = await askLive(project, "What is Stair progress?", turns);
  assert.match(stair.lead, /Stair progress/);
  const electrical = await askLive(project, "same for Electrical", turns);
  assert.equal(electrical.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");
  assert.equal(/not available/i.test(`${electrical.lead} ${electrical.rest} ${electrical.gaps.join(" ")}`), false);

  turns.length = 0;
  await askLive(project, "How many ACC issues are open?", turns);
  const overdue = await askLive(project, "how many are overdue?", turns);
  assert.match(overdue.lead, /ACC/);
  assert.match(overdue.lead, /overdue/);
  assert.equal(overdue.lead.startsWith(`${overdueAcc.length} `), true);
  assert.equal(overdue.lead.startsWith(`${openAcc.length} `), false);
  assert.equal(rowsOf(overdue).length, overdueAcc.length);

  turns.length = 0;
  await askLive(project, "Which trade is furthest behind?", turns);
  const freshPunch = await askLive(project, "How many punch items are open?", turns);
  assert.equal(freshPunch.lead.startsWith(`${openPunch.length} `), true);
  const freshShown = await askLive(project, "show them", turns);
  assert.equal(freshShown.list.length, openPunch.length);

  turns.length = 0;
  const onlyHall = await askLive(project, "How many ACC issues are open?", turns);
  const onlyB = await askLive(project, "only Hall B", turns);
  assert.match(onlyHall.lead, /ACC issues are open/);
  assert.equal(onlyB.lead.startsWith(`${hallB.length} `), true);
  assert.match(onlyB.lead, /Hall B/);

  turns.length = 0;
  const electricalFirst = await askLive(project, "What is Electrical progress?", turns);
  assert.equal(electricalFirst.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");
  const finish = await askLive(project, "What is the finish date?", turns);
  assert.match(finish.lead, /Electrical/);
  assert.match(finish.lead, /Oct 29, 2026/);
  const should = await askLive(project, "Is that when electrical should as well?", turns);
  assert.match(should.lead, /Electrical/);
  assert.equal(/should isn't in the files/i.test(`${should.lead} ${should.rest}`), false);

  turns.length = 0;
  const path = await askLive(project, "What is on the critical path?", turns);
  assert.equal(path.lead, "16 activities are on the critical path.");
  const risk = await askLive(project, "are any of those activities at risk of being delayed?", turns);
  assert.match(risk.lead, /of those 16 critical path activities/);

  const both = await answerFor([project], "Which trade is furthest behind, and how many punch items are open?");
  assert.match(both.lead, /Stair is furthest behind/);
  assert.match(`${both.lead} ${both.rest}`, /9 punch items are open/);
  const tradeFinish = await answerFor([project], "Which trade is furthest behind, and what is the finish date?");
  assert.match(tradeFinish.lead, /Stair is furthest behind/);
  assert.match(`${tradeFinish.lead} ${tradeFinish.rest}`, /Stair finishes/);
  const afterStairFinish = await answerFor([project], "and the finish date?", [furthest.question], furthest, [{ question: furthest.question, answer: furthest }]);
  assert.match(afterStairFinish.lead, /Stair finishes/);
  const standalone = await answerFor([project], "What is the finish date?");
  assert.equal(standalone.lead, "The project finishes Mar 2, 2027.");
  const half = await answerFor([project], "Which trade is furthest behind, and how many CxAlloy issues are open?");
  assert.match(half.lead, /Stair is furthest behind/);
  assert.match(`${half.rest} ${half.gaps.join(" ")}`, /CxAlloy issues are not in the files/);

  turns.length = 0;
  await askLive(project, "How many ACC issues are open?", turns);
  const hallAsk = await askLive(project, "what about Hall B?", turns);
  assert.equal(hallAsk.lead.startsWith(`${hallB.length} `), true);
  const nestedFresh = await askLive(project, "just the ones on Hall A Floor 1", turns);
  const hallAFloor1 = openAcc.filter((row) => underNamed(project, row.placeId, "Hall A") && underNamed(project, row.placeId, "Floor 1"));
  assert.match(nestedFresh.lead, /Hall A/);
  assert.match(nestedFresh.lead, /Floor 1/);
  assert.equal(nestedFresh.lead.startsWith(`${hallAFloor1.length} `), true);
  assert.equal(rowsOf(nestedFresh).every((row) => /Hall A/.test(row.place) && /Floor 1/.test(row.place)), true);
  const closedFresh = await askLive(project, "how about the closed ones?", turns);
  const closedHallAFloor1 = closedAcc.filter((row) => underNamed(project, row.placeId, "Hall A") && underNamed(project, row.placeId, "Floor 1"));
  assert.match(closedFresh.lead, /closed/);
  assert.match(closedFresh.lead, /Hall A/);
  assert.match(closedFresh.lead, /Floor 1/);
  assert.equal(closedFresh.lead.startsWith(`${closedHallAFloor1.length} `), true);
  turns.length = 0;
  const sameTrade = await askLive(project, "What is Device progress?", turns);
  assert.match(sameTrade.lead, /Device progress/);
  const sameElectrical = await askLive(project, "same for Electrical", turns);
  assert.equal(sameElectrical.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");
});

function quietGap(question: string, lead: string): Answer {
  return {
    question,
    lead,
    rest: "",
    scopes: [],
    asOf: "",
    sourceLine: "",
    visual: "none",
    cardTitle: "",
    list: [],
    evidence: [],
    more: 0,
    rank: [],
    line: [],
    callout: "",
    gaps: [],
    followups: [],
  };
}

function askFiles(project: Project, question: string, turns: ChatTurn[]): Answer {
  if (turns.length && isListFollowUp(question)) {
    const last = lastRealAnswer(turns) ?? turns.at(-1)?.answer;
    const listed = last ? followUpAnswer([project], question, last) : null;
    if (listed) return listed;
  }
  const resolved = resolveFollowUp([project], question, turns);
  if (resolved.missingPlace) return quietGap(question, `${resolved.missingPlace} is not here.`);
  const asked = resolved.question;
  if (usesLocalAnswer(asked)) return answerFromPlans([project], asked, []);
  const planned = planFromQuestion(asked);
  if (planned) return answerFromPlans([project], asked, [planned]);
  const named = plansFor(asked);
  if (named.length) {
    const text = asked.toLowerCase();
    const meaning = /\bclosed\b/.test(text) && !/\bopen\b/.test(text) ? "closed" : /\bopen\b/.test(text) ? "open" : "any";
    return answerFromPlans([project], asked, named.map((item) => ({ ...item, meaning, overdue: /\boverdue\b/.test(text) })));
  }
  return answerFromPlans([project], asked, []);
}

test("a working subject survives a gap, and a complete new question starts fresh", async () => {
  const project = await loadDemo();
  const acc = currentRecords(project, "acc-issues");
  const openAcc = acc.filter((row) => row.meaning === "open");
  const hallB = openAcc.filter((row) => underNamed(project, row.placeId, "Hall B"));
  const behind = answerFromPlans([project], "how many trades are behind?", []);
  assert.match(behind.lead, /trades? (is|are) behind/);
  assert.equal(/\bACC\b/.test(behind.lead), false);
  const behindCount = Number(behind.lead.match(/^(\d+)/)?.[1] ?? 0);
  assert.equal(behindCount > 0, true);
  assert.equal(behind.rank.length, behindCount);

  const turns: ChatTurn[] = [];
  const step = (question: string) => {
    const answer = askFiles(project, question, turns);
    turns.push({ question, answer });
    return answer;
  };

  const accOpen = step("How many ACC issues are open?");
  assert.equal(accOpen.lead.startsWith(`${openAcc.length} `), true);
  assert.match(accOpen.lead, /ACC issues are open/);
  const kept = workingSubject([project], turns);
  assert.equal(kept?.source, "acc-issues");
  assert.equal(kept?.meaning, "open");
  assert.equal(kept?.kind, "records");
  assert.equal((kept?.records.length ?? 0) > 0, true);

  const trades = step("how many trades are behind?");
  assert.equal(trades.lead, behind.lead);
  assert.equal(trades.lead.startsWith(`${openAcc.length} `), false);
  assert.equal(/\bACC\b/.test(`${trades.lead} ${trades.rest}`), false);
  assert.equal(trades.rank.length, behindCount);
  assert.equal(resolveFollowUp([project], "how many trades are behind?", [{ question: accOpen.question, answer: accOpen }]).continued, false);

  turns.length = 0;
  step("How many ACC issues are open?");
  const missing = step("what about Level 3?");
  assert.equal(missing.lead, "Level 3 is not here.");
  const afterGap = workingSubject([project], turns);
  assert.equal(afterGap?.source, "acc-issues");
  assert.equal(afterGap?.meaning, "open");
  const hallAsk = step("what about Hall B?");
  assert.match(hallAsk.lead, /Hall B/);
  assert.match(hallAsk.lead, /ACC/);
  assert.equal(hallAsk.lead.startsWith(`${hallB.length} `), true);
  assert.equal(hallAsk.lead.startsWith(`${openAcc.length} `), false);
  const hallRows = rowsOf(hallAsk);
  assert.equal(hallRows.length, hallB.length);
  assert.equal(hallRows.every((row) => /Hall B/.test(row.place)), true);
  assert.equal(hallRows.some((row) => /Hall A/.test(row.place)), false);

  turns.length = 0;
  const liveTurns: ChatTurn[] = [];
  const liveAcc = await askLive(project, "How many ACC issues are open?", liveTurns);
  assert.equal(liveAcc.lead.startsWith(`${openAcc.length} `), true);
  const liveTrades = await askLive(project, "how many trades are behind?", liveTurns);
  assert.equal(liveTrades.lead, behind.lead);
  assert.equal(/\bACC\b/.test(`${liveTrades.lead} ${liveTrades.rest}`), false);
  assert.equal(liveTrades.rank.length, behindCount);

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const liveMissing = await askLive(project, "what about Level 3?", liveTurns);
  assert.equal(liveMissing.lead, "Level 3 is not here.");
  const liveHall = await askLive(project, "what about Hall B?", liveTurns);
  assert.equal(liveHall.lead.startsWith(`${hallB.length} `), true);
  assert.match(liveHall.lead, /Hall B/);
  assert.equal(rowsOf(liveHall).length, hallB.length);
  assert.equal(rowsOf(liveHall).every((row) => /Hall B/.test(row.place)), true);

  liveTurns.length = 0;
  await askLive(project, "Which trade is furthest behind?", liveTurns);
  const livePunch = await askLive(project, "How many punch items are open?", liveTurns);
  const openPunch = currentRecords(project, "procore-punch").filter((row) => row.meaning === "open");
  assert.equal(livePunch.lead.startsWith(`${openPunch.length} `), true);
  assert.match(livePunch.lead, /punch/);
});

test("a new measure or source starts fresh, and show them lists the last real records after a gap", async () => {
  const project = await loadDemo();
  const acc = currentRecords(project, "acc-issues");
  const openAcc = acc.filter((row) => row.meaning === "open");
  const hallBFloor1 = openAcc.filter((row) => underNamed(project, row.placeId, "Hall B") && underNamed(project, row.placeId, "Floor 1"));
  const closedAcc = acc.filter((row) => row.meaning === "closed");
  const hallB = openAcc.filter((row) => underNamed(project, row.placeId, "Hall B"));
  const behind = answerFromPlans([project], "How many trades are behind?", []);
  assert.equal(behind.lead, "24 trades are behind.");
  assert.equal(openAcc.length, 29);
  assert.equal(closedAcc.length, 13);
  assert.equal(hallB.length, 17);
  assert.equal(hallBFloor1.length, 7);

  const fileTurns: ChatTurn[] = [];
  const fileStep = (question: string) => {
    const answer = askFiles(project, question, fileTurns);
    fileTurns.push({ question, answer });
    return answer;
  };

  fileStep("How many ACC issues are open?");
  const tradesAbout = fileStep("what about trades?");
  assert.equal(tradesAbout.lead, "24 trades are behind.");
  assert.equal(/\bACC\b/.test(tradesAbout.lead), false);
  assert.equal(tradesAbout.rank.length, 24);

  fileTurns.length = 0;
  fileStep("How many ACC issues are open?");
  const tradesBehind = fileStep("what about trades that are behind?");
  assert.equal(tradesBehind.lead, "24 trades are behind.");
  assert.equal(tradesBehind.rank.length, 24);

  fileTurns.length = 0;
  fileStep("How many ACC issues are open?");
  const electricalAbout = fileStep("what about Electrical?");
  assert.equal(electricalAbout.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");

  fileTurns.length = 0;
  fileStep("How many ACC issues are open?");
  const finishAbout = fileStep("what about the finish date?");
  assert.equal(finishAbout.lead, "The project finishes Mar 2, 2027.");

  fileTurns.length = 0;
  fileStep("How many ACC issues are open?");
  const finishHow = fileStep("how about the finish date?");
  assert.equal(finishHow.lead, "The project finishes Mar 2, 2027.");

  fileTurns.length = 0;
  fileStep("How many ACC issues are open?");
  const missing = fileStep("what about Level 3?");
  assert.equal(missing.lead, "Level 3 is not here.");
  const shown = fileStep("show them");
  assert.equal(shown.list.length, 29);
  assert.match(shown.lead, /^29 ACC issues are open/);
  assert.equal(shown.list.every((row) => row.source === "ACC" || /ACC/i.test(row.source)), true);

  const kept = workingSubject([project], fileTurns);
  assert.equal(kept?.source, "acc-issues");
  assert.equal(kept?.trade, "");

  const liveTurns: ChatTurn[] = [];
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const liveTrades = await askLive(project, "what about trades?", liveTurns);
  assert.equal(liveTrades.lead, "24 trades are behind.");

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const liveBehind = await askLive(project, "what about trades that are behind?", liveTurns);
  assert.equal(liveBehind.lead, "24 trades are behind.");

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const liveElectrical = await askLive(project, "what about Electrical?", liveTurns);
  assert.equal(liveElectrical.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const liveFinish = await askLive(project, "what about the finish date?", liveTurns);
  assert.equal(liveFinish.lead, "The project finishes Mar 2, 2027.");

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const liveHowFinish = await askLive(project, "how about the finish date?", liveTurns);
  assert.equal(liveHowFinish.lead, "The project finishes Mar 2, 2027.");

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const liveMissing = await askLive(project, "what about Level 3?", liveTurns);
  assert.equal(liveMissing.lead, "Level 3 is not here.");
  const liveShown = await askLive(project, "show them", liveTurns);
  assert.equal(liveShown.list.length, 29);
  assert.match(liveShown.lead, /^29 ACC issues are open/);

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const liveCountBehind = await askLive(project, "how many trades are behind?", liveTurns);
  assert.equal(liveCountBehind.lead, "24 trades are behind.");
  const nested = await askLive(project, "what about Hall B Floor 1?", liveTurns);
  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const nestedOnly = await askLive(project, "what about Hall B Floor 1?", liveTurns);
  assert.equal(nestedOnly.lead.startsWith("7 "), true);
  assert.equal(rowsOf(nestedOnly).every((row) => /Hall B/.test(row.place) && /Floor 1/.test(row.place)), true);
  assert.equal(rowsOf(nestedOnly).some((row) => /Hall A/.test(row.place)), false);
  void nested;

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const closed = await askLive(project, "what about closed ones?", liveTurns);
  assert.equal(closed.lead.startsWith("13 "), true);
  assert.match(closed.lead, /closed/);

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  assert.equal((await askLive(project, "what about Level 3?", liveTurns)).lead, "Level 3 is not here.");
  const hall = await askLive(project, "what about Hall B?", liveTurns);
  assert.equal(hall.lead.startsWith("17 "), true);

  liveTurns.length = 0;
  await askLive(project, "What is Stair progress?", liveTurns);
  const same = await askLive(project, "same for Electrical", liveTurns);
  assert.equal(same.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");

  liveTurns.length = 0;
  await askLive(project, "What is Electrical progress?", liveTurns);
  const finish = await askLive(project, "What is the finish date?", liveTurns);
  assert.match(finish.lead, /Electrical finishes Oct 29, 2026/);
});

test("places and floors keep their grain, and do not answer as trades", async () => {
  const project = await loadDemo();
  const acc = currentRecords(project, "acc-issues");
  const openAcc = acc.filter((row) => row.meaning === "open");
  const hallBFloor1 = openAcc.filter((row) => underNamed(project, row.placeId, "Hall B") && underNamed(project, row.placeId, "Floor 1"));
  const closedAcc = acc.filter((row) => row.meaning === "closed");
  const hallB = openAcc.filter((row) => underNamed(project, row.placeId, "Hall B"));
  const trades = answerFromPlans([project], "How many trades are behind?", []);
  const places = answerFromPlans([project], "How many places are behind?", []);
  const floors = answerFromPlans([project], "How many floors are behind?", []);
  assert.equal(openAcc.length, 29);
  assert.equal(closedAcc.length, 13);
  assert.equal(hallB.length, 17);
  assert.equal(hallBFloor1.length, 7);
  assert.equal(trades.lead, "24 trades are behind.");
  assert.equal(/\btrades\b/.test(places.lead), false);
  assert.equal(/\btrades\b/.test(floors.lead), false);
  assert.match(places.lead, /\bplaces?\b/);
  assert.match(floors.lead, /\bfloors?\b/);
  assert.equal(places.lead.includes("24"), false);
  assert.equal(floors.lead.includes("24"), false);

  const fileTurns: ChatTurn[] = [];
  const fileStep = (question: string) => {
    const answer = askFiles(project, question, fileTurns);
    fileTurns.push({ question, answer });
    return answer;
  };

  fileStep("How many ACC issues are open?");
  const placesAbout = fileStep("what about places?");
  assert.equal(placesAbout.lead, places.lead);
  assert.equal(/\btrades\b/.test(placesAbout.lead), false);
  assert.equal(placesAbout.lead.includes("24"), false);

  fileTurns.length = 0;
  fileStep("How many ACC issues are open?");
  const floorsAbout = fileStep("what about floors?");
  assert.equal(floorsAbout.lead, floors.lead);
  assert.equal(/\btrades\b/.test(floorsAbout.lead), false);
  assert.equal(floorsAbout.lead.includes("24"), false);

  const liveTurns: ChatTurn[] = [];
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const livePlaces = await askLive(project, "what about places?", liveTurns);
  assert.equal(livePlaces.lead, places.lead);
  assert.equal(/\btrades\b/.test(livePlaces.lead), false);

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const liveFloors = await askLive(project, "what about floors?", liveTurns);
  assert.equal(liveFloors.lead, floors.lead);
  assert.equal(/\btrades\b/.test(liveFloors.lead), false);

  const livePlacesAlone = await answerFor([project], "How many places are behind?");
  assert.equal(livePlacesAlone.lead, places.lead);
  assert.equal(/\btrades\b/.test(livePlacesAlone.lead), false);

  const liveFloorsAlone = await answerFor([project], "How many floors are behind?");
  assert.equal(liveFloorsAlone.lead, floors.lead);
  assert.equal(/\btrades\b/.test(liveFloorsAlone.lead), false);

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  assert.equal((await askLive(project, "what about trades?", liveTurns)).lead, "24 trades are behind.");

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  assert.equal((await askLive(project, "what about Electrical?", liveTurns)).lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  assert.equal((await askLive(project, "what about the finish date?", liveTurns)).lead, "The project finishes Mar 2, 2027.");

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  assert.equal((await askLive(project, "what about Level 3?", liveTurns)).lead, "Level 3 is not here.");
  const shown = await askLive(project, "show them", liveTurns);
  assert.equal(shown.list.length, 29);
  assert.match(shown.lead, /^29 ACC issues are open/);

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const nested = await askLive(project, "what about Hall B Floor 1?", liveTurns);
  assert.equal(nested.lead.startsWith("7 "), true);
  assert.equal(rowsOf(nested).every((row) => /Hall B/.test(row.place) && /Floor 1/.test(row.place)), true);
  assert.equal(rowsOf(nested).some((row) => /Hall A/.test(row.place)), false);

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  const closed = await askLive(project, "what about closed ones?", liveTurns);
  assert.equal(closed.lead.startsWith("13 "), true);
  assert.match(closed.lead, /closed/);

  liveTurns.length = 0;
  await askLive(project, "How many ACC issues are open?", liveTurns);
  assert.equal((await askLive(project, "what about Level 3?", liveTurns)).lead, "Level 3 is not here.");
  assert.equal((await askLive(project, "what about Hall B?", liveTurns)).lead.startsWith("17 "), true);

  liveTurns.length = 0;
  await askLive(project, "What is Stair progress?", liveTurns);
  assert.equal((await askLive(project, "same for Electrical", liveTurns)).lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");

  liveTurns.length = 0;
  await askLive(project, "What is Electrical progress?", liveTurns);
  assert.match((await askLive(project, "What is the finish date?", liveTurns)).lead, /Electrical finishes Oct 29, 2026/);
});

test("a chat can stay, leave, and return after a drill-down", async () => {
  const project = await loadDemo();
  const punch = currentRecords(project, "procore-punch");
  const openPunch = punch.filter((row) => row.meaning === "open");
  const pending = punch.find((row) => /confirmation pending|not supplied/i.test(row.locationRaw));
  assert.equal(openPunch.length, 9);
  assert.ok(pending);
  assert.equal(pending?.placeId, null);
  assert.match(pending?.locationRaw ?? "", /Panel Room|not supplied|pending/i);

  const turns: ChatTurn[] = [];
  await askLive(project, "What is Electrical progress?", turns);
  const finish = await askLive(project, "What is the finish date?", turns);
  assert.match(finish.lead, /Electrical finishes Oct 29, 2026/);
  const should = await askLive(project, "Is that when Electrical should as well?", turns);
  assert.match(should.lead, /Electrical finishes Oct 29, 2026/);
  const projectFinish = await askLive(project, "What about the entire project?", turns);
  assert.equal(projectFinish.lead, "The project finishes Mar 2, 2027.");
  const again = await askLive(project, "for the entire project?", turns);
  assert.equal(again.lead, "The project finishes Mar 2, 2027.");
  const back = await askLive(project, "What about Electrical?", turns);
  assert.match(back.lead, /Electrical finishes Oct 29, 2026/);

  turns.length = 0;
  await askLive(project, "What is Electrical progress?", turns);
  await askLive(project, "What is the finish date?", turns);
  const others = await askLive(project, "What are the finish dates for other trades?", turns);
  assert.equal(/\bElectrical\b/.test(others.lead), false);
  assert.equal(others.lead.includes("2823"), false);
  assert.equal(others.lead.includes("items are in the current file"), false);
  assert.equal(others.rank.length > 1, true);
  assert.equal(others.rank.every((row) => row.label !== "Electrical" && Boolean(row.finish)), true);
  assert.equal(others.rank.some((row) => row.finish), true);

  turns.length = 0;
  await askLive(project, "What is Electrical progress?", turns);
  const rfis = await askLive(project, "How many RFIs are open?", turns);
  assert.match(rfis.lead, /^1 RFI is open/);
  assert.equal(/\bElectrical\b/.test(rfis.lead), false);

  turns.length = 0;
  const acc = await askLive(project, "How many ACC issues are open?", turns);
  assert.match(acc.lead, /^29 ACC issues are open/);
  const shown = await askLive(project, "show them", turns);
  assert.equal(shown.list.length, 29);
  const hallB = await askLive(project, "drill down to Hall B", turns);
  assert.equal(hallB.lead.startsWith("17 "), true);
  assert.match(hallB.lead, /Hall B/);

  turns.length = 0;
  await askLive(project, "Which trade is furthest behind?", turns);
  await askLive(project, "What location is stair furthest behind in?", turns);
  const punchThere = await askLive(project, "Are there any punch items open at these locations?", turns);
  assert.equal(punchThere.lead.startsWith("5 "), true);
  assert.match(punchThere.lead, /Floor 1/);
  assert.match(punchThere.lead, /Floor 3/);
  const punchRows = rowsOf(punchThere);
  assert.equal(punchRows.length, 5);
  assert.equal(punchRows.some((row) => /spare panel|Panel Room|Zone A2/i.test(`${row.title} ${row.place}`)), false);
  const wholePunch = await askLive(project, "what about the entire project?", turns);
  assert.equal(wholePunch.lead.startsWith("9 "), true);
  assert.match(wholePunch.lead, /punch/);
  const punchShown = await askLive(project, "show them", turns);
  assert.equal(punchShown.list.length, 9);

  turns.length = 0;
  await askLive(project, "What is Electrical progress?", turns);
  await askLive(project, "What is the finish date?", turns);
  const corrected = await askLive(project, "No, I meant the whole project.", turns);
  assert.equal(corrected.lead, "The project finishes Mar 2, 2027.");

  turns.length = 0;
  await askLive(project, "What is Stair progress?", turns);
  const same = await askLive(project, "Same for Electrical.", turns);
  assert.equal(same.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");

  turns.length = 0;
  await askLive(project, "How many ACC issues are open?", turns);
  await askLive(project, "what about Hall B?", turns);
  const hallA = await askLive(project, "What about Hall A?", turns);
  assert.match(hallA.lead, /Hall A/);
  assert.equal(hallA.lead.startsWith("17 "), false);

  turns.length = 0;
  await askLive(project, "How many ACC issues are open?", turns);
  assert.equal((await askLive(project, "what about Level 3?", turns)).lead, "Level 3 is not here.");
  const afterGap = await askLive(project, "How many RFIs are open?", turns);
  assert.match(afterGap.lead, /^1 RFI is open/);

  turns.length = 0;
  await askLive(project, "Which trade is furthest behind?", turns);
  await askLive(project, "What location is stair furthest behind in?", turns);
  await askLive(project, "Are there any punch items open at these locations?", turns);
  await askLive(project, "what about the entire project?", turns);
  const those = await askLive(project, "Are there any punch items open at those locations?", turns);
  assert.equal(those.lead.startsWith("5 "), false);
  assert.equal(those.lead.startsWith("9 "), true);

  const half = await answerFor([project], "How many RFIs are open, and how many CxAlloy issues are open?");
  assert.match(half.lead, /1 RFI is open/);
  assert.match(`${half.rest} ${half.gaps.join(" ")}`, /CxAlloy issues are not in the files/);

  const path = await answerFor([project], "What is on the critical path?");
  const risk = await answerFor([project], "are any of those activities at risk of being delayed?", [path.question], path, [{ question: path.question, answer: path }]);
  assert.match(risk.lead, /of those 16 critical path activities/);
  const tradeFinish = await answerFor([project], "Which trade is furthest behind, and what is the finish date?");
  assert.match(`${tradeFinish.lead} ${tradeFinish.rest}`, /Stair finishes/);
});
