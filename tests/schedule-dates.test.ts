import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { columnsFor, fillStoredDates, parseStoredDate, reviewImport } from "../lib/import";
import { answerFromPlans, type Plan } from "../lib/answer";
import { describeProjects, queryRecords, querySchedule } from "../lib/metrics";
import { localAnswer } from "../lib/progress-answer";
import { readP6 } from "../lib/p6";
import { readTable } from "../lib/sheet";
import type { ImportDraft, ImportRecord, Person, Project } from "../lib/types";
import { loadDemo } from "./load-demo";
import { onCustomer } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-schedule-dates-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

function draftFromBytes(fileName: string, bytes: Buffer): ImportDraft {
  const table = readTable(fileName, bytes, "mdy");
  assert.equal("code" in table, false);
  if ("code" in table) throw new Error(table.code);
  return {
    datasetName: "Primavera P6",
    preset: "p6-schedule",
    fileName,
    sheetName: table.sheetName,
    exportDate: table.exportDate || "2026-12-06",
    dateOrder: "mdy",
    headers: table.headers,
    rows: table.rows,
    columns: columnsFor(table.headers, null, "p6-schedule"),
    valuesConfirmed: true,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

function job(): Project {
  return {
    id: "made-up",
    name: "Made-up job",
    owner: "Ada",
    timeZone: "America/Chicago",
    structureId: "hall",
    ranks: ["Hall"],
    locations: [
      { id: "north", name: "North wing", rank: "Hall", parentId: null },
      { id: "south", name: "South wing", rank: "Hall", parentId: null },
    ],
    members: [{ id: "ada", sub: ada.sub, email: ada.email, name: "Ada", role: "admin" }],
    trades: ["Electrical", "Plumbing"],
    companies: ["North Co"],
    questions: [],
    datasets: [],
    draft: null,
  };
}

function acceptSchedule(project: Project, draft: ImportDraft) {
  const review = reviewImport(project, draft, null);
  project.datasets = [{
    id: "p6",
    name: "Primavera P6",
    preset: "p6-schedule",
    dateOrder: "mdy",
    columns: draft.columns.flatMap((column) => (column.use === "" ? [] : [{ header: column.header, use: column.use }])),
    places: [],
    statuses: [],
    trades: [],
    companies: [],
    versions: [{
      id: "v1",
      exportDate: draft.exportDate,
      acceptedAt: "2026-12-06T00:00:00.000Z",
      acceptedBy: "Ada",
      fileName: draft.fileName,
      label: "",
      current: true,
      records: review.records,
      scheduleDates: "current",
    }],
    rejections: [],
  }];
  return review.records;
}

function latest(values: string[]) {
  return values.filter(Boolean).sort().at(-1) ?? "";
}

function earliest(values: string[]) {
  return values.filter(Boolean).sort()[0] ?? "";
}

function checkSpans(project: Project) {
  const all = querySchedule([project]);
  assert.equal(all.ok, true);
  if (!all.ok) return;
  assert.equal(all.finish, latest(all.rows.map((row) => row.finish)));
  assert.equal(all.start, earliest(all.rows.map((row) => row.start)));
  const described = describeProjects([project]);
  for (const trade of described.trades) {
    const result = querySchedule([project], { trades: [trade] });
    if (!result.ok) continue;
    assert.equal(result.finish, latest(result.rows.map((row) => row.finish)), trade);
    assert.equal(result.start, earliest(result.rows.map((row) => row.start)), trade);
  }
  for (const place of described.places) {
    const result = querySchedule([project], { places: [place] });
    if (!result.ok) continue;
    if (result.total === 0) {
      assert.equal(result.finish, "");
      continue;
    }
    assert.equal(result.finish, latest(result.rows.map((row) => row.finish)), place);
    assert.equal(result.start, earliest(result.rows.map((row) => row.start)), place);
  }
  for (const groupBy of ["trade", "place"] as const) {
    const grouped = querySchedule([project], { groupBy });
    assert.equal(grouped.ok, true);
    if (!grouped.ok) return;
    assert.equal(grouped.finish, all.finish);
    assert.equal(grouped.start, all.start);
    for (const group of grouped.groups) {
      const rows = all.rows.filter((row) => (groupBy === "trade" ? row.trade : row.place) === group.label);
      assert.equal(group.finish, latest(rows.map((row) => row.finish)), group.label);
      assert.equal(group.start, earliest(rows.map((row) => row.start)), group.label);
    }
  }
}

const madeUpXer = `ERMHDR	20.12	2026-12-06	Project	admin	admin	dbxDatabaseNoName	Project Management	USD
%T	PROJECT
%F	proj_id	last_recalc_date	plan_end_date	scd_end_date
%R	1	2026-12-06 17:00	2026-11-01 17:00	2027-04-01 17:00
%T	PROJWBS
%F	wbs_id	proj_id	proj_node_flag	wbs_name	parent_wbs_id
%R	1	1	Y	Job	
%R	2	1	N	North wing	1
%R	3	1	N	South wing	1
%T	RSRC
%F	rsrc_id	rsrc_name
%R	2	North Co
%T	TASK
%F	task_id	wbs_id	phys_complete_pct	status_code	task_code	task_name	rsrc_id	total_float_hr_cnt	act_start_date	act_end_date	early_start_date	early_end_date	target_start_date	target_end_date	driving_path_flag
%R	1	2	100	TK_Complete	A1	Pipe	2	10	2026-10-01 08:00	2026-10-20 17:00	2026-10-01 08:00	2026-10-20 17:00	2026-09-01 08:00	2026-09-15 17:00	N
%R	2	2	40	TK_Active	A2	Wire	2	4	2026-11-01 08:00		2026-11-01 08:00	2027-01-15 17:00	2026-10-01 08:00	2026-12-01 17:00	N
%R	3	3	0	TK_NotStart	A3	Trim	2	0			2027-02-01 08:00	2027-03-10 17:00	2027-01-01 08:00	2027-02-01 17:00	Y
%T	UDFTYPE
%F	udf_type_id	udf_type_label
%R	9	Discipline
%T	UDFVALUE
%F	udf_type_id	fk_id	udf_text
%R	9	1	Plumbing
%R	9	2	Electrical
%R	9	3	Electrical
%E
`;

const madeUpXml = `<?xml version="1.0" encoding="utf-8"?>
<APIBusinessObjects>
  <Project>
    <Name>Made-up job</Name>
    <DataDate>2026-12-06T17:00:00</DataDate>
    <ScheduledFinishDate>2027-04-01T17:00:00</ScheduledFinishDate>
  </Project>
  <WBS>
    <ObjectId>2</ObjectId>
    <Name>North wing</Name>
    <ParentObjectId>1</ParentObjectId>
  </WBS>
  <WBS>
    <ObjectId>3</ObjectId>
    <Name>South wing</Name>
    <ParentObjectId>1</ParentObjectId>
  </WBS>
  <Resource>
    <ObjectId>2</ObjectId>
    <Name>North Co</Name>
  </Resource>
  <Activity>
    <Id>A1</Id>
    <Name>Pipe</Name>
    <Status>Completed</Status>
    <WBSObjectId>2</WBSObjectId>
    <Discipline>Plumbing</Discipline>
    <PrimaryResourceObjectId>2</PrimaryResourceObjectId>
    <ActualStartDate>2026-10-01T08:00:00</ActualStartDate>
    <ActualFinishDate>2026-10-20T17:00:00</ActualFinishDate>
    <StartDate>2026-10-01T08:00:00</StartDate>
    <FinishDate>2026-10-20T17:00:00</FinishDate>
    <PlannedStartDate>2026-09-01T08:00:00</PlannedStartDate>
    <PlannedFinishDate>2026-09-15T17:00:00</PlannedFinishDate>
    <PhysicalPercentComplete>100</PhysicalPercentComplete>
    <TotalFloat>10</TotalFloat>
    <DrivingPathFlag>N</DrivingPathFlag>
  </Activity>
  <Activity>
    <Id>A2</Id>
    <Name>Wire</Name>
    <Status>In Progress</Status>
    <WBSObjectId>2</WBSObjectId>
    <Discipline>Electrical</Discipline>
    <PrimaryResourceObjectId>2</PrimaryResourceObjectId>
    <ActualStartDate>2026-11-01T08:00:00</ActualStartDate>
    <StartDate>2026-11-01T08:00:00</StartDate>
    <FinishDate>2027-01-15T17:00:00</FinishDate>
    <PlannedStartDate>2026-10-01T08:00:00</PlannedStartDate>
    <PlannedFinishDate>2026-12-01T17:00:00</PlannedFinishDate>
    <PhysicalPercentComplete>40</PhysicalPercentComplete>
    <TotalFloat>4</TotalFloat>
    <DrivingPathFlag>N</DrivingPathFlag>
  </Activity>
  <Activity>
    <Id>A3</Id>
    <Name>Trim</Name>
    <Status>Not Started</Status>
    <WBSObjectId>3</WBSObjectId>
    <Discipline>Electrical</Discipline>
    <PrimaryResourceObjectId>2</PrimaryResourceObjectId>
    <StartDate>2027-02-01T08:00:00</StartDate>
    <FinishDate>2027-03-10T17:00:00</FinishDate>
    <PlannedStartDate>2027-01-01T08:00:00</PlannedStartDate>
    <PlannedFinishDate>2027-02-01T17:00:00</PlannedFinishDate>
    <PhysicalPercentComplete>0</PhysicalPercentComplete>
    <TotalFloat>0</TotalFloat>
    <DrivingPathFlag>Y</DrivingPathFlag>
  </Activity>
</APIBusinessObjects>
`;

test("two-digit years follow the declared day and month order", () => {
  assert.equal(parseStoredDate("10/28/26", "mdy"), "2026-10-28");
  assert.equal(parseStoredDate("28/10/26", "dmy"), "2026-10-28");
  assert.equal(parseStoredDate("10/28/26", "dmy"), null);
  assert.equal(parseStoredDate("28-10-26", "dmy"), "2026-10-28");
  assert.equal(parseStoredDate("06 Dec 26", "mdy"), "2026-12-06");
  assert.equal(parseStoredDate("01/01/00", "mdy"), "2000-01-01");
});

test("the demo uses current schedule dates and the open RFI due date", async () => {
  const project = await loadDemo();
  checkSpans(project);
  const electrical = querySchedule([project], { trades: ["Electrical"] });
  assert.equal(electrical.ok, true);
  if (!electrical.ok) return;
  assert.equal(electrical.finish, "2027-01-21");
  assert.equal(electrical.rows.some((row) => row.plannedFinish), true);
  assert.equal(electrical.start, earliest(electrical.rows.map((row) => row.start)));
  const stair = querySchedule([project], { trades: ["Stair"] });
  assert.equal(stair.ok, true);
  if (!stair.ok) return;
  assert.equal(stair.finish, "2026-12-10");
  const projectFinish = querySchedule([project]);
  assert.equal(projectFinish.ok, true);
  if (!projectFinish.ok) return;
  assert.equal(projectFinish.finish, "2027-03-02");
  const critical = querySchedule([project], { critical: true });
  assert.equal(critical.ok, true);
  if (!critical.ok) return;
  assert.equal(critical.total, 16);
  const risk = querySchedule([project], { atRisk: true });
  assert.equal(risk.ok, true);
  if (!risk.ok) return;
  assert.equal(risk.total, 0);
  assert.equal(projectFinish.baselineChecked, false);
  assert.equal(projectFinish.baselineNote, "The baseline part couldn't be checked.");
  const rfis = queryRecords([project], { sources: ["procore-rfi"], status: "open" });
  assert.equal(rfis.ok, true);
  if (!rfis.ok) return;
  assert.equal(rfis.total, 1);
  assert.equal(rfis.rows[0]?.due, "2026-10-28");
  assert.equal((rfis.rows[0]?.overdueDays ?? 0) > 0, true);
});

test("a made-up schedule uses the same start and finish rule for every trade and place", () => {
  const project = job();
  acceptSchedule(project, draftFromBytes("made-up.xer", Buffer.from(madeUpXer)));
  checkSpans(project);
  const all = querySchedule([project]);
  assert.equal(all.ok, true);
  if (!all.ok) return;
  assert.equal(all.start, "2026-10-01");
  assert.equal(all.finish, "2027-03-10");
  const electrical = querySchedule([project], { trades: ["Electrical"] });
  assert.equal(electrical.ok, true);
  if (!electrical.ok) return;
  assert.equal(electrical.finish, "2027-03-10");
  assert.equal(electrical.rows.find((row) => row.key === "A2")?.plannedFinish, "2026-12-01");
  assert.equal(electrical.rows.find((row) => row.key === "A2")?.finish, "2027-01-15");
});

test("a limit shortens groups and still accounts for every row", async () => {
  const project = await loadDemo();
  for (const groupBy of ["trade", "place"] as const) {
    const grouped = querySchedule([project], { groupBy });
    assert.equal(grouped.ok, true);
    if (!grouped.ok) return;
    assert.equal(grouped.groups.reduce((sum, row) => sum + row.count, 0) + grouped.ungrouped + grouped.rowsInGroupsLeftOut, grouped.total);
    const limited = querySchedule([project], { groupBy, limit: 1 });
    assert.equal(limited.ok, true);
    if (!limited.ok) return;
    assert.equal(limited.groups.reduce((sum, row) => sum + row.count, 0) + limited.ungrouped + limited.rowsInGroupsLeftOut, limited.total);
    assert.equal(limited.start, grouped.start);
    assert.equal(limited.finish, grouped.finish);
    assert.equal(limited.groupsLeftOut, Math.max(0, grouped.groups.length - 1));
  }
  const records = queryRecords([project], { sources: ["procore-punch"], status: "open", groupBy: "trade" });
  assert.equal(records.ok, true);
  if (!records.ok) return;
  assert.equal(records.groups.reduce((sum, row) => sum + row.count, 0) + records.ungrouped + records.rowsInGroupsLeftOut, records.total);
  const limitedRecords = queryRecords([project], { sources: ["procore-punch"], status: "open", groupBy: "trade", limit: 1 });
  assert.equal(limitedRecords.ok, true);
  if (!limitedRecords.ok) return;
  assert.equal(
    limitedRecords.groups.reduce((sum, row) => sum + row.count, 0) + limitedRecords.ungrouped + limitedRecords.rowsInGroupsLeftOut,
    limitedRecords.total,
  );
});

test("the same schedule as XER and as XML gives the same dates", () => {
  const xer = readP6("made-up.xer", Buffer.from(madeUpXer));
  const xml = readP6("made-up.xml", Buffer.from(madeUpXml));
  assert.equal("code" in xer, false);
  assert.equal("code" in xml, false);
  if ("code" in xer || "code" in xml) return;
  const xerDates = xer.rows.map((row) => [row[0], row[6], row[7], row[15], row[16]]);
  const xmlDates = xml.rows.map((row) => [row[0], row[6], row[7], row[15], row[16]]);
  assert.deepEqual(xmlDates, xerDates);
});

test("dates already imported are filled from the raw text that was kept", () => {
  const record = {
    key: "1",
    title: "Open item",
    statusRaw: "Open",
    meaning: "open",
    locationRaw: "",
    placeId: null,
    tradeRaw: "",
    trade: null,
    companyRaw: "",
    company: null,
    ball: "",
    due: null,
    dueRaw: "10/28/26",
    created: null,
    createdRaw: "10/25/26",
    closed: null,
    closedRaw: "",
    conflicts: [],
    originals: [],
  } as ImportRecord;
  fillStoredDates(record, "mdy");
  assert.equal(record.due, "2026-10-28");
  assert.equal(record.created, "2026-10-25");
  record.closedRaw = "10/29/26";
  fillStoredDates(record, "mdy");
  assert.equal(record.closed, "2026-10-29");
});

test("the same schedule file and export date can be imported again, and an older import is marked", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Reimport job",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const first = draftFromBytes("made-up.xer", Buffer.from(madeUpXer));
  assert.equal((await store.beginImport("production", ada, created.id, first)).ok, true);
  assert.equal((await store.saveValues("production", ada, created.id, { places: [], statuses: [], trades: [], companies: [] })).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const again = draftFromBytes("made-up.xer", Buffer.from(madeUpXer));
  assert.equal((await store.beginImport("production", ada, created.id, again)).ok, true);
  assert.equal((await store.saveValues("production", ada, created.id, { places: [], statuses: [], trades: [], companies: [] })).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const loaded = await store.projectFor("production", created.id, ada);
  const version = loaded?.datasets.find((item) => item.preset === "p6-schedule")?.versions.find((item) => item.current);
  assert.equal(version?.scheduleDates, "current");
  assert.equal(version?.needsScheduleReimport, false);

  const stale = await store.projectFor("production", created.id, ada);
  const dataset = stale?.datasets.find((item) => item.preset === "p6-schedule");
  if (dataset?.versions[0]) {
    dataset.versions[0].scheduleDates = undefined;
    dataset.versions[0].needsScheduleReimport = true;
  }
  const refused = querySchedule(stale ? [stale] : []);
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.equal(refused.code, "needs-reimport");
});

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

test("a stale schedule is not answered as zero, and a current project is not blocked by another project's stale schedule", () => {
  const current = job();
  current.id = "current-job";
  current.name = "Current job";
  acceptSchedule(current, draftFromBytes("made-up.xer", Buffer.from(madeUpXer)));
  const stale = job();
  stale.id = "stale-job";
  stale.name = "Stale job";
  acceptSchedule(stale, draftFromBytes("made-up.xer", Buffer.from(madeUpXer)));
  const version = stale.datasets[0]?.versions[0];
  if (version) {
    version.scheduleDates = undefined;
    version.needsScheduleReimport = true;
  }

  const named = querySchedule([current, stale], { projects: ["Current job"] });
  assert.equal(named.ok, true);
  if (!named.ok) return;
  assert.equal(named.finish, "2027-03-10");

  const both = querySchedule([current, stale]);
  assert.equal(both.ok, false);
  if (!both.ok) assert.equal(both.code, "needs-reimport");

  const counted = answerFromPlans([stale], "How many schedule activities are there?", [
    plan("How many schedule activities are there?", { source: "p6-schedule", ask: "count" }),
  ]);
  assert.equal(counted.lead, "Import the schedule again.");
  assert.equal(/\b0\b/.test(`${counted.lead} ${counted.rest}`), false);

  const twoPart = localAnswer([stale], "What is the finish date, and what is on the critical path?");
  assert.ok(twoPart);
  const text = `${twoPart?.lead ?? ""} ${twoPart?.rest ?? ""} ${twoPart?.gaps.join(" ") ?? ""}`;
  assert.match(text, /Import the schedule again/);
  assert.equal(/schedule is not in the files/i.test(text), false);
});
