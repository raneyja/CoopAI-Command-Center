import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { answerFromPlans, type Plan } from "../lib/answer";
import { answerFor } from "../lib/answer-model";
import { measureAnswer } from "../lib/progress-answer";
import { columnsFor } from "../lib/import";
import { readTable } from "../lib/sheet";
import type { ImportDraft, LocationNode, Person, Project } from "../lib/types";
import { onCustomer } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-slots-"));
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
    measure: "",
    grain: "",
    turn: "",
    excludeTrade: "",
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

async function loadDemo(): Promise<Project> {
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
    const parentId = !place.parent ? "" : ids.get(place.parent) ?? "";
    assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: place.name, rank: place.rank, parentId })).ok, true);
    const saved = (await store.projectFor("production", created.id, ada))?.locations.find(
      (item) => item.name === place.name && item.parentId === (parentId || null),
    );
    assert.ok(saved, place.name);
    ids.set(place.name, saved.id);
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

test("computed slots answer finish, another trade, and punch places without dumping the file", async () => {
  const project = await loadDemo();
  const electrical = await answerFor([project], "What is Electrical progress?");
  assert.equal(electrical.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");
  assert.equal(electrical.slots?.trade, "Electrical");
  assert.equal(electrical.slots?.measure, "progress");

  const finish = measureAnswer([project], "What is the finish date?", plan("What is the finish date?", { measure: "finish", source: "p6-schedule", trade: "Electrical", turn: "stay" }));
  assert.equal(finish?.lead, "Electrical finishes Oct 29, 2026.");
  assert.equal(finish?.slots?.trade, "Electrical");

  const projectFinish = measureAnswer([project], "What about the entire project?", plan("What about the entire project?", { measure: "finish", source: "p6-schedule", grain: "project", turn: "leave" }));
  assert.equal(projectFinish?.lead, "The project finishes Mar 2, 2027.");

  const another = measureAnswer([project], "Name another trade.", plan("Name another trade.", { measure: "finish", source: "p6-schedule", grain: "one", excludeTrade: "Electrical", turn: "leave" }));
  assert.ok(another?.lead);
  assert.equal(/\bElectrical\b/.test(another?.lead ?? ""), false);
  assert.match(another?.lead ?? "", /finishes/);
  assert.equal((another?.lead ?? "").includes("isn't in the files"), false);
  const answeredTrade = (another?.lead ?? "").match(/^(.+?) finishes /)?.[1] ?? "";
  assert.ok(answeredTrade);
  assert.equal(another?.slots?.trade, answeredTrade);
  assert.equal(answeredTrade.includes("·"), false);
  assert.notEqual(another?.slots?.trade, "Open · Procore RFIs");

  const namedFinish = await answerFor([project], "when does Electrical finish?");
  assert.equal(namedFinish.lead, "Electrical finishes Oct 29, 2026.");
  assert.equal(namedFinish.slots?.trade, "Electrical");
  assert.equal(namedFinish.slots?.measure, "finish");

  const missingTrade = answerFromPlans([project], "Name another trade.", [
    plan("Name another trade.", { ask: "missing", missing: "trade", source: "", measure: "" }),
  ]);
  assert.equal(/trade isn't in the files/i.test(`${missingTrade.lead} ${missingTrade.rest} ${missingTrade.gaps.join(" ")}`), false);
  const missingEnd = answerFromPlans([project], "Tell me another trade and its end date.", [
    plan("Tell me another trade and its end date.", { ask: "missing", missing: "end date", source: "", measure: "" }),
  ]);
  assert.equal(/end date isn't in the files/i.test(`${missingEnd.lead} ${missingEnd.rest} ${missingEnd.gaps.join(" ")}`), false);

  const others = measureAnswer([project], "What are the finish dates for other trades?", plan("What are the finish dates for other trades?", { measure: "finish", source: "p6-schedule", grain: "others", excludeTrade: "Electrical", turn: "leave" }));
  assert.equal(/\bElectrical\b/.test(others?.lead ?? ""), false);
  assert.equal((others?.rank.length ?? 0) > 1, true);
  assert.equal(others?.rank.every((row) => row.label !== "Electrical" && Boolean(row.finish)), true);

  const punch = answerFromPlans([project], "Are there any punch items open at these locations?", [
    plan("Are there any punch items open at these locations?", { ask: "count", meaning: "open", source: "procore-punch", place: "Floor 1", places: ["Floor 1", "Floor 3"], measure: "records", turn: "stay" }),
  ]);
  assert.equal(punch.lead.startsWith("5 "), true);
  assert.match(punch.lead, /Floor 1/);
  assert.match(punch.lead, /Floor 3/);
  const rows = punch.list.length ? punch.list : punch.evidence;
  assert.equal(rows.length, 5);
  assert.equal(rows.some((row) => /spare panel|Panel Room|Zone A2/i.test(`${row.title} ${row.place}`)), false);

  const dump = answerFromPlans([project], "Name another trade.", [
    plan("Name another trade.", { ask: "count", source: "", measure: "" }),
  ]);
  assert.equal(dump.lead.includes("items are in the current file"), false);
  assert.equal(dump.evidence.length, 0);

  const rfis = await answerFor([project], "How many RFIs are open?");
  assert.match(rfis.lead, /^1 RFI is open/);
  assert.equal(rfis.slots?.source, "procore-rfi");
  assert.equal(rfis.slots?.trade ?? "", "");
  assert.notEqual(rfis.slots?.trade, "Open · Procore RFIs");
  assert.equal((rfis.scopes[0] ?? "").includes("Open"), true);
  assert.equal((rfis.slots?.trade ?? "").includes("Procore"), false);
  assert.equal((rfis.slots?.trade ?? "").includes("Open"), false);

  if (!process.env.OPENAI_API_KEY) {
    const blocked = await answerFor([project], "What is the finish date?", [electrical.question], electrical, [{ question: electrical.question, answer: electrical }]);
    assert.equal(blocked.lead, "A model needs to be connected.");
    assert.equal(blocked.lead.includes("The project finishes"), false);
    assert.equal(blocked.lead.includes("items are in the current file"), false);
    const completeFollowUp = await answerFor([project], "How many RFIs are open?", [electrical.question], electrical, [{ question: electrical.question, answer: electrical }]);
    assert.equal(completeFollowUp.lead, "A model needs to be connected.");
    assert.equal(/^1 RFI is open/.test(completeFollowUp.lead), false);
  }
});
