import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { answerFromPlans, followUpAnswer, isListFollowUp, planFromQuestion, type Answer, type Plan } from "../lib/answer";
import { answerFor } from "../lib/answer-model";
import { resolveFollowUp, type ChatTurn } from "../lib/chat-context";
import { splitClauses } from "../lib/progress-answer";
import { columnsFor } from "../lib/import";
import { readTable } from "../lib/sheet";
import type { ImportDraft, LocationNode, Person, Project } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-chat-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const fixtures = path.join(process.cwd(), "tests/fixtures");
const doxelFile = "/cursor/stores/bc-82df29ec-8c4f-4126-a3a5-efef9e087ac4/uploads/historical-progress.csv";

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
    { name: "HA-L1-S", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "HA-L2-N", rank: "Zone", parent: "Hall A/Floor 2" },
    { name: "HA-L2-S", rank: "Zone", parent: "Hall A/Floor 2" },
    { name: "HB-L1-N", rank: "Zone", parent: "Hall B/Floor 1" },
    { name: "HB-L1-S", rank: "Zone", parent: "Hall B/Floor 1" },
    { name: "HB-L2-N", rank: "Zone", parent: "Hall B/Floor 2" },
    { name: "HB-L2-S", rank: "Zone", parent: "Hall B/Floor 2" },
  ];
}

async function loadDemo(): Promise<Project> {
  const store = await import("../lib/store");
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

  const punchTable = readTable("punch_list.csv", readFileSync(path.join(fixtures, "punch_list.csv")), "mdy");
  const accTable = readTable("issue-summary.xlsx", readFileSync(path.join(fixtures, "issue-summary.xlsx")), "mdy", "Issues");
  const p6Table = readTable("DataCenterDemo2025_P6_Schedule.xer", readFileSync(path.join(fixtures, "DataCenterDemo2025_P6_Schedule.xer")), "mdy");
  const doxelTable = readTable("historical-progress.csv", readFileSync(doxelFile), "mdy");
  assert.equal("code" in punchTable, false);
  assert.equal("code" in accTable, false);
  assert.equal("code" in p6Table, false);
  assert.equal("code" in doxelTable, false);
  if ("code" in punchTable || "code" in accTable || "code" in p6Table || "code" in doxelTable) throw new Error("table");

  const files: ImportDraft[] = [
    draftFromTable("procore-punch", "Procore punch", "punch_list.csv", punchTable, "2026-11-30"),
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
