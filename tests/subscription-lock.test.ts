import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { setClock } from "../lib/clock";
import { columnsFor } from "../lib/import";
import { lockKind, lockSentence } from "../lib/operators";
import type { Customer, ImportDraft, Person } from "../lib/types";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-lock-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };

function person(tag: string, name: string): Person {
  return { sub: `user:${tag}`, email: `${tag}@example.com`, name };
}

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
        questions: [],
        datasets: [
          {
            id: "demo-punch",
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
                id: "demo-v1",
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
        dashboards: [],
        draft: null,
      },
    ],
  }),
);

test.afterEach(() => {
  setClock(null);
});

async function readyCustomer(name: string, seats = "3") {
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  const created = await store.createCustomerAccount("production", jonathan, name);
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error("customer");
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, created.id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats,
        status: "active",
      })
    ).ok,
    true,
  );
  return { store, id: created.id };
}

async function confirmAdmin(store: typeof import("../lib/store"), customerId: string, who: Person) {
  assert.equal(
    (await store.inviteCustomerAdminRecord("production", jonathan, customerId, { name: who.name, email: who.email }, "https://coopai.example")).ok,
    true,
  );
  const token = await store.inviteTokenFor("production", customerId, who.email);
  assert.equal((await store.confirmInviteRecord("production", who, token)).ok, true);
}

async function withProject(store: typeof import("../lib/store"), admin: Person, name: string) {
  const created = await store.createProjectRecord("production", { name, structureId: "hall", copyFromId: "", person: admin });
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error("project");
  assert.equal((await keepOldImport(admin, created.id), await store.beginImport("production", admin, created.id, punch([["1", "Door", "Work Required"]]))).ok, true);
  assert.equal((await store.acceptImport("production", admin, created.id)).ok, true);
  return created.id;
}

function storedProject(projectId: string) {
  const saved = JSON.parse(readFileSync(process.env.COOPAI_STORE!, "utf8")) as {
    projects: { id: string; datasets: unknown[] }[];
    customers: Customer[];
  };
  return {
    project: saved.projects.find((item) => item.id === projectId),
    customers: saved.customers,
  };
}

test("lock rules treat a passed end date as ended, and leave an empty end date and a future start open", () => {
  const open: Customer = {
    id: "lock-rules",
    name: "Rules",
    people: [],
    legacyRoles: false,
    subscription: { startDate: "2027-06-01", endDate: "", seats: 2, status: "active" },
  };
  assert.equal(lockKind(open, "2026-12-29"), null);
  assert.equal(lockKind({ ...open, subscription: { startDate: "2026-01-01", endDate: "2026-12-29", seats: 2, status: "active" } }, "2026-12-29"), null);
  assert.equal(lockKind({ ...open, subscription: { startDate: "2026-01-01", endDate: "2026-12-28", seats: 2, status: "active" } }, "2026-12-29"), "ended");
  assert.equal(lockKind({ ...open, subscription: { startDate: "2026-01-01", endDate: "2027-12-31", seats: 2, status: "suspended" } }, "2026-12-29"), "suspended");
  assert.equal(lockKind({ ...open, subscription: { startDate: "2026-01-01", endDate: "2027-12-31", seats: 2, status: "ended" } }, "2026-12-29"), "ended");
  assert.equal(lockSentence("suspended"), "This subscription is suspended.");
  assert.equal(lockSentence("ended"), "This subscription has ended.");
  assert.equal(lockKind({ ...open, id: "coopai-test", legacyRoles: true, subscription: { startDate: "", endDate: "2020-01-01", seats: 0, status: "ended" } }, "2026-12-29"), null);
});

test("an Active customer with an end date still ahead can open a project", async () => {
  setClock("2026-12-29");
  const ada = person("open-ada", "Ada");
  const { store, id } = await readyCustomer("Open Co");
  await confirmAdmin(store, id, ada);
  const projectId = await withProject(store, ada, "Open job");
  assert.equal(await store.subscriptionLock("production", ada), null);
  assert.equal((await store.projectFor("production", projectId, ada))?.name, "Open job");
  assert.equal((await store.listProjects("production", ada)).length, 1);
});

test("a passed end date, Suspended, and Ended lock the customer with one sentence", async () => {
  setClock("2026-12-29");
  const ada = person("lock-ada", "Ada");
  const sam = person("lock-sam", "Sam");
  const { store, id } = await readyCustomer("Lock Co");
  await confirmAdmin(store, id, ada);
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok,
    true,
  );
  const samToken = await store.inviteTokenFor("production", id, sam.email);
  assert.equal((await store.confirmInviteRecord("production", sam, samToken)).ok, true);
  const projectId = await withProject(store, ada, "Lock job");
  assert.equal((await store.assignProjectsRecord("production", ada, sam.email, [projectId])).ok, true);

  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2026-12-28",
        seats: "3",
        status: "active",
      })
    ).ok,
    true,
  );
  assert.equal((await store.subscriptionLock("production", ada))?.sentence, "This subscription has ended.");
  assert.equal((await store.subscriptionLock("production", sam))?.sentence, "This subscription has ended.");
  assert.equal(await store.projectFor("production", projectId, ada), null);
  assert.equal(await store.projectFor("production", projectId, sam), null);
  assert.equal((await store.listProjects("production", ada)).length, 0);
  assert.equal(await store.customerPeople("production", ada), null);
  assert.equal((await store.portfolioDashboards("production", ada)).length, 0);

  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "suspended",
      })
    ).ok,
    true,
  );
  assert.equal((await store.subscriptionLock("production", ada))?.sentence, "This subscription is suspended.");
  assert.equal(await store.projectFor("production", projectId, ada), null);
  assert.equal(storedProject(projectId).project?.datasets.length, 1);

  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "ended",
      })
    ).ok,
    true,
  );
  assert.equal((await store.subscriptionLock("production", ada))?.sentence, "This subscription has ended.");
  assert.equal(await store.projectFor("production", projectId, ada), null);
});

test("an invite can still be confirmed on a locked customer, and that person sees the same sentence", async () => {
  setClock("2026-12-29");
  const ada = person("invite-ada", "Ada");
  const lee = person("invite-lee", "Lee");
  const { store, id } = await readyCustomer("Invite Lock Co");
  await confirmAdmin(store, id, ada);
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", ada, { name: lee.name, email: lee.email, role: "standard" }, "https://coopai.example")).ok,
    true,
  );
  const token = await store.inviteTokenFor("production", id, lee.email);
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "suspended",
      })
    ).ok,
    true,
  );
  assert.equal((await store.readInviteConfirm("production", token)).status, "open");
  assert.equal((await store.confirmInviteRecord("production", lee, token)).ok, true);
  assert.equal(await store.inviteOnly("production", lee), false);
  assert.equal((await store.subscriptionLock("production", lee))?.sentence, "This subscription is suspended.");
  assert.equal((await store.listProjects("production", lee)).length, 0);
});

test("an operator extends the end date or sets Active, and access returns", async () => {
  setClock("2026-12-29");
  const ada = person("restore-ada", "Ada");
  const { store, id } = await readyCustomer("Restore Co");
  await confirmAdmin(store, id, ada);
  const projectId = await withProject(store, ada, "Restore job");

  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2026-12-28",
        seats: "3",
        status: "active",
      })
    ).ok,
    true,
  );
  assert.equal(await store.projectFor("production", projectId, ada), null);
  assert.equal((await store.operatorCustomer("production", jonathan, id))?.name, "Restore Co");
  assert.equal(await store.projectFor("production", projectId, jonathan), null);

  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "active",
      })
    ).ok,
    true,
  );
  assert.equal(await store.subscriptionLock("production", ada), null);
  assert.equal((await store.projectFor("production", projectId, ada))?.name, "Restore job");
  assert.equal((await store.projectFor("production", projectId, ada))?.datasets.length, 1);

  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "suspended",
      })
    ).ok,
    true,
  );
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "active",
      })
    ).ok,
    true,
  );
  assert.equal((await store.projectFor("production", projectId, ada))?.datasets.length, 1);
});

test("after 90 days Ended the project files are gone, and the customer and people stay", async () => {
  setClock("2026-01-01");
  const ada = person("keep-ada", "Ada");
  const { store, id } = await readyCustomer("Keep Co");
  await confirmAdmin(store, id, ada);
  const projectId = await withProject(store, ada, "Keep job");
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "ended",
      })
    ).ok,
    true,
  );
  setClock("2026-03-31");
  assert.equal(storedProject(projectId).project?.datasets.length, 1);
  assert.equal((await store.listProjects("production", ada)).length, 0);

  setClock("2026-04-01");
  assert.equal((await store.subscriptionLock("production", ada))?.sentence, "This subscription has ended.");
  const after = storedProject(projectId);
  assert.equal(after.project?.datasets.length, 0);
  assert.equal(after.customers.find((customer) => customer.id === id)?.people.some((item) => item.email === ada.email), true);
  assert.equal((await store.operatorCustomer("production", jonathan, id))?.people.length, 1);

  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "active",
      })
    ).ok,
    true,
  );
  assert.equal((await store.projectFor("production", projectId, ada))?.name, "Keep job");
  assert.equal((await store.projectFor("production", projectId, ada))?.datasets.length, 0);
});

test("a later ending deletes newly imported files after another 90 days", async () => {
  setClock("2026-01-01");
  const ada = person("again-ada", "Ada");
  const { store, id } = await readyCustomer("Again Co");
  await confirmAdmin(store, id, ada);
  const projectId = await withProject(store, ada, "Again job");
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "ended",
      })
    ).ok,
    true,
  );
  setClock("2026-04-01");
  assert.equal((await store.listProjects("production", ada)).length, 0);
  assert.equal(storedProject(projectId).project?.datasets.length, 0);

  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "active",
      })
    ).ok,
    true,
  );
  assert.equal((await store.projectFor("production", projectId, ada))?.datasets.length, 0);
  assert.equal((await keepOldImport(ada, projectId), await store.beginImport("production", ada, projectId, punch([["2", "New door", "Work Required"]], "2026-04-02"))).ok, true);
  assert.equal((await store.acceptImport("production", ada, projectId)).ok, true);
  assert.equal((await store.projectFor("production", projectId, ada))?.datasets.length, 1);

  setClock("2026-04-02");
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "ended",
      })
    ).ok,
    true,
  );
  setClock("2026-06-30");
  assert.equal(storedProject(projectId).project?.datasets.length, 1);
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "active",
      })
    ).ok,
    true,
  );
  assert.equal((await store.projectFor("production", projectId, ada))?.datasets.length, 1);

  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "ended",
      })
    ).ok,
    true,
  );
  setClock("2026-09-28");
  assert.equal((await store.subscriptionLock("production", ada))?.sentence, "This subscription has ended.");
  const later = storedProject(projectId);
  assert.equal(later.project?.datasets.length, 0);
  assert.equal(later.customers.find((customer) => customer.id === id)?.people.some((item) => item.email === ada.email), true);
});

test("Suspended for 90 days does not delete the files, and an extension before 90 days keeps them", async () => {
  setClock("2026-01-01");
  const ada = person("hold-ada", "Ada");
  const { store, id } = await readyCustomer("Hold Co");
  await confirmAdmin(store, id, ada);
  const projectId = await withProject(store, ada, "Hold job");
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "suspended",
      })
    ).ok,
    true,
  );
  setClock("2026-04-01");
  assert.equal((await store.subscriptionLock("production", ada))?.sentence, "This subscription is suspended.");
  assert.equal(storedProject(projectId).project?.datasets.length, 1);

  setClock("2026-01-01");
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "ended",
      })
    ).ok,
    true,
  );
  setClock("2026-03-15");
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "3",
        status: "active",
      })
    ).ok,
    true,
  );
  setClock("2026-04-15");
  assert.equal((await store.projectFor("production", projectId, ada))?.datasets.length, 1);
});

test("the CoopAI demo still opens, and a lock on that customer does not delete the demo files", async () => {
  setClock("2026-01-01");
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  assert.equal((await store.projectFor("production", "demo", jonathan))?.name, "Demo job");
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, "coopai-test", {
        startDate: "2026-01-01",
        endDate: "2020-01-01",
        seats: "0",
        status: "ended",
      })
    ).ok,
    true,
  );
  setClock("2026-04-15");
  assert.equal(await store.subscriptionLock("production", jonathan), null);
  assert.equal((await store.projectFor("production", "demo", jonathan))?.name, "Demo job");
  assert.equal((await store.projectFor("production", "demo", jonathan))?.datasets.length, 1);
});
