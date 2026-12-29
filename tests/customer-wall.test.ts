import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { answerFromPlans, type Plan } from "../lib/answer";
import { columnsFor } from "../lib/import";
import type { ImportDraft, Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-wall-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const blair: Person = { sub: "user:blair", email: "blair@example.com", name: "Blair" };
const outsider: Person = { sub: "user:outsider", email: "outsider@example.com", name: "Outsider" };
const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };

function punch(rows: string[][], date = "2026-12-15"): ImportDraft {
  const headers = ["#", "Title", "Status"];
  return {
    datasetName: "Procore punch",
    preset: "procore-punch",
    fileName: `punch_${date}.csv`,
    sheetName: "CSV",
    exportDate: date,
    dateOrder: "mdy",
    headers,
    rows,
    columns: columnsFor(headers, null, "procore-punch"),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

function openByProject(text: string): Plan {
  return {
    text,
    ask: "group",
    meaning: "open",
    overdue: false,
    olderThanDays: null,
    limit: null,
    sort: "count",
    source: "procore-punch",
    place: "",
    trade: "",
    company: "",
    project: "",
    groupBy: "project",
    missing: "",
  };
}

test("existing projects and people move onto the CoopAI test customer, and the demo stays open", async () => {
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      projects: [
        {
          id: "demo",
          name: "Demo job",
          owner: "Jonathan",
          timeZone: "America/Chicago",
          structureId: "hall",
          ranks: ["Hall"],
          locations: [],
          members: [{ id: "jonathan", sub: jonathan.sub, email: jonathan.email, name: "Jonathan", role: "admin" }],
          trades: [],
          companies: [],
          questions: ["What is open?"],
          datasets: [
            {
              id: "punch",
              name: "Procore punch",
              preset: "procore-punch",
              dateOrder: "mdy",
              columns: [],
              places: [],
              statuses: [],
              trades: [],
              companies: [],
              versions: [
                {
                  id: "v1",
                  exportDate: "2026-12-15",
                  acceptedAt: "2026-12-15T00:00:00.000Z",
                  acceptedBy: "Jonathan",
                  fileName: "punch.csv",
                  label: "",
                  current: true,
                  records: [],
                  recordCount: 1,
                  openCount: 1,
                },
              ],
              rejections: [],
            },
          ],
          dashboards: [{ id: "demo-board", name: "Demo board", owner: "Jonathan", charts: [] }],
          draft: null,
        },
      ],
      questions: ["Which project is behind?"],
      dashboards: [{ id: "portfolio-board", name: "Portfolio board", owner: "Jonathan", charts: [] }],
      chats: [{ id: "demo-chat", projectId: "demo", owner: jonathan.sub, turns: [{ question: "What is open?", answer: { lead: "1 item is open." } }] }],
    }),
  );
  const store = await import("../lib/store");
  const opened = await store.projectFor("production", "demo", jonathan);
  assert.equal(opened?.name, "Demo job");
  assert.equal(opened?.datasets[0]?.name, "Procore punch");
  assert.equal(opened?.dashboards[0]?.name, "Demo board");
  assert.equal((await store.listProjects("production", jonathan)).length, 1);
  assert.equal((await store.readChat("production", jonathan, "demo-chat"))?.id, "demo-chat");
  assert.equal((await store.portfolioDashboards("production", jonathan)).some((item) => item.id === "portfolio-board"), true);
  assert.deepEqual(await store.portfolioQuestions("production", jonathan), ["Which project is behind?"]);
  assert.equal(await store.projectFor("production", "demo", outsider), null);
  assert.equal((await store.listProjects("production", outsider)).length, 0);
  assert.equal((await store.createProjectRecord("production", { name: "Outsider job", structureId: "hall", copyFromId: "", person: outsider })).ok, false);
});

test("two customers cannot open each other's project, answer, dashboard, or evidence", async () => {
  const store = await import("../lib/store");
  const customerA = await store.addCustomerRecord("production", { name: "Customer A", person: ada });
  const customerB = await store.addCustomerRecord("production", { name: "Second customer", person: blair });
  assert.equal(customerA.ok, true);
  assert.equal(customerB.ok, true);

  const east = await store.createProjectRecord("production", { name: "East Job", structureId: "hall", copyFromId: "", person: ada });
  const west = await store.createProjectRecord("production", { name: "West Job", structureId: "hall", copyFromId: "", person: blair });
  assert.equal(east.ok, true);
  assert.equal(west.ok, true);
  if (!east.ok || !west.ok) return;

  assert.equal((await store.beginImport("production", ada, east.id, punch([["1", "Door", "Work Required"]]))).ok, true);
  assert.equal((await store.acceptImport("production", ada, east.id)).ok, true);
  assert.equal((await store.beginImport("production", blair, west.id, punch([["9", "Secret", "Work Required"]]))).ok, true);
  assert.equal((await store.acceptImport("production", blair, west.id)).ok, true);

  const adaBoard = await store.createDashboard("production", ada, "", "Ada portfolio");
  const blairBoard = await store.createDashboard("production", blair, "", "Blair portfolio");
  assert.equal(adaBoard.ok, true);
  assert.equal(blairBoard.ok, true);
  if (!adaBoard.ok || !blairBoard.ok) return;
  assert.equal((await store.saveChart("production", ada, "", adaBoard.id, { title: "Open", question: "which project has the most open items?" })).ok, true);
  assert.equal((await store.saveChart("production", blair, "", blairBoard.id, { title: "Open", question: "which project has the most open items?" })).ok, true);

  const adaChat = await store.writeTurn("production", ada, {
    chatId: "",
    projectId: east.id,
    question: "What is open?",
    answer: {
      question: "What is open?",
      lead: "1 punch item is open.",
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
    },
    prior: [],
  });
  await store.rememberQuestion("production", ada, "", "Which project has the most open items?");
  await store.rememberQuestion("production", blair, "", "Show Blair only");

  assert.equal(await store.projectFor("production", west.id, ada), null);
  assert.equal(await store.projectFor("production", east.id, blair), null);
  assert.equal((await store.projectFor("production", east.id, ada))?.datasets[0]?.versions[0]?.records[0]?.title, "Door");
  assert.equal((await store.listProjects("production", ada)).some((project) => project.name === "West Job"), false);
  assert.equal((await store.listProjects("production", blair)).some((project) => project.name === "East Job"), false);

  const adaVisible = await store.listProjects("production", ada);
  const adaAnswer = answerFromPlans(adaVisible, "which project has the most open items?", [openByProject("which project has the most open items?")]);
  assert.equal(adaAnswer.lead.includes("West"), false);
  assert.equal(adaAnswer.lead.includes("Secret"), false);
  assert.match(adaAnswer.lead, /East Job/);

  const blairVisible = await store.listProjects("production", blair);
  const blairAnswer = answerFromPlans(blairVisible, "which project has the most open items?", [openByProject("which project has the most open items?")]);
  assert.equal(blairAnswer.lead.includes("East"), false);
  assert.match(blairAnswer.lead, /West Job/);

  assert.equal((await store.portfolioDashboards("production", ada)).some((item) => item.id === blairBoard.id), false);
  assert.equal((await store.portfolioDashboards("production", blair)).some((item) => item.id === adaBoard.id), false);
  assert.equal((await store.portfolioQuestions("production", ada)).includes("Show Blair only"), false);
  assert.equal((await store.portfolioQuestions("production", blair)).includes("Which project has the most open items?"), false);
  assert.equal(await store.readChat("production", blair, adaChat), null);
  assert.equal((await store.saveChart("production", ada, "", blairBoard.id, { title: "Stolen", question: "which project has the most open items?" })).ok, false);
  assert.equal((await store.beginImport("production", ada, west.id, punch([["2", "Paint", "Closed"]]))).ok, false);

  assert.equal((await store.projectFor("production", "demo", jonathan))?.name, "Demo job");
  assert.equal(await store.projectFor("production", "demo", ada), null);
  assert.equal(await store.projectFor("production", east.id, outsider), null);
  assert.equal((await store.listProjects("production", outsider)).length, 0);
  assert.equal((await store.portfolioDashboards("production", outsider)).length, 0);
});
