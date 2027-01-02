import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Person } from "../lib/types";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-demo-migrate-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };
const mia: Person = { sub: "user:mia", email: "mia@example.com", name: "Mia" };
const vic: Person = { sub: "user:vic", email: "vic@example.com", name: "Vic" };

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
        members: [
          { id: "jonathan", sub: jonathan.sub, email: jonathan.email, name: "Jonathan", role: "admin" },
          { id: "mia", sub: mia.sub, email: mia.email, name: "Mia", role: "member" },
          { id: "vic", sub: vic.sub, email: vic.email, name: "Vic", role: "viewer" },
        ],
        trades: [],
        companies: [],
        questions: [],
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
        dashboards: [
          { id: "mia-board", name: "Mia board", owner: "Mia", ownerSub: mia.sub, charts: [] },
          { id: "vic-board", name: "Vic board", owner: "Vic", ownerSub: vic.sub, charts: [] },
        ],
        draft: null,
      },
    ],
    dashboards: [{ id: "portfolio-board", name: "Portfolio board", owner: "Mia", ownerSub: mia.sub, charts: [] }],
  }),
);

function stored() {
  return JSON.parse(readFileSync(process.env.COOPAI_STORE!, "utf8")) as {
    customers: { id: string; legacyRoles?: boolean; people: { email: string; role?: string; projectIds?: string[] }[] }[];
    projects: { id: string; datasets: unknown[] }[];
    audit?: { who: string; what: string }[];
  };
}

test("the CoopAI demo moves to Admin and Standard user, and the move stays", async () => {
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);

  assert.equal((await store.customerSeat("production", jonathan))?.legacy, false);
  assert.equal((await store.customerSeat("production", jonathan))?.role, "admin");
  assert.equal((await store.customerSeat("production", mia))?.role, "standard");
  assert.equal((await store.customerSeat("production", vic))?.role, "standard");
  assert.equal(await store.roleForProject("production", jonathan, "demo"), "admin");
  assert.equal(await store.roleForProject("production", mia, "demo"), "standard");
  assert.equal(await store.roleForProject("production", vic, "demo"), "standard");
  assert.equal((await store.projectFor("production", "demo", jonathan))?.name, "Demo job");
  assert.equal((await store.projectFor("production", "demo", mia))?.datasets.length, 1);
  assert.equal((await store.projectFor("production", "demo", vic))?.name, "Demo job");
  assert.equal((await keepOldImport(mia, "demo"), await store.beginImport("production", mia, "demo", {
    datasetName: "Procore punch",
    preset: "procore-punch",
    fileName: "punch.csv",
    sheetName: "CSV",
    exportDate: "2026-12-16",
    dateOrder: "mdy",
    headers: ["#", "Title", "Status"],
    rows: [["1", "Door", "Open"]],
    columns: [],
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  })).ok, false);
  assert.equal((await store.createDashboard("production", vic, "demo", "Vic weekly")).ok, true);
  assert.equal((await store.inviteMemberRecord("production", jonathan, "demo", { name: "Lee", email: "lee@example.com", role: "member" })).ok, false);
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", jonathan, { name: "Lee", email: "lee@example.com", role: "standard" }, "https://coopai.example")).ok,
    true,
  );

  const people = await store.customerPeople("production", jonathan);
  assert.equal(people?.people.find((item) => item.email === jonathan.email)?.role, "admin");
  assert.equal(people?.people.find((item) => item.email === mia.email)?.role, "standard");
  assert.deepEqual(people?.people.find((item) => item.email === mia.email)?.projectIds, ["demo"]);
  assert.equal(people?.people.find((item) => item.email === vic.email)?.role, "standard");
  assert.deepEqual(people?.people.find((item) => item.email === vic.email)?.projectIds, ["demo"]);
  assert.equal(people?.seatLimit, false);

  const log = await store.customerLog("production", jonathan);
  const whats = (log?.lines ?? []).map((line) => line.what);
  assert.equal(whats.includes("Changed Mia to Standard user"), true);
  assert.equal(whats.includes("Changed Vic to Standard user"), true);
  assert.equal(whats.includes("Changed Jonathan to Admin"), true);
  assert.equal((log?.lines ?? []).every((line) => line.who && line.when), true);

  assert.equal((await store.projectDashboards("production", mia, "demo")).some((item) => item.id === "mia-board"), true);
  assert.equal((await store.projectDashboards("production", mia, "demo")).some((item) => item.id === "vic-board"), false);
  assert.equal((await store.projectDashboards("production", jonathan, "demo")).some((item) => item.id === "mia-board"), false);
  assert.equal((await store.projectDashboards("production", vic, "demo")).some((item) => item.id === "vic-board"), true);
  assert.equal((await store.portfolioDashboards("production", mia)).some((item) => item.id === "portfolio-board"), true);
  assert.equal((await store.portfolioDashboards("production", jonathan)).some((item) => item.id === "portfolio-board"), false);
  assert.equal((await store.saveChart("production", jonathan, "demo", "mia-board", { title: "Open", question: "how many punch items are still open?" })).ok, false);

  const first = stored();
  assert.equal(first.customers.find((customer) => customer.id === "coopai-test")?.legacyRoles, false);
  await store.listProjects("production", jonathan);
  const again = stored();
  assert.equal(again.customers.find((customer) => customer.id === "coopai-test")?.legacyRoles, false);
  assert.equal(again.customers.find((customer) => customer.id === "coopai-test")?.people.find((item) => item.email === mia.email)?.role, "standard");
  assert.equal((await store.customerSeat("production", mia))?.role, "standard");
  assert.equal(again.projects.find((project) => project.id === "demo")?.datasets.length, 1);
  assert.equal(await store.subscriptionLock("production", jonathan), null);
});
