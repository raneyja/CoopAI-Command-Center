import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { addMonths, setClock } from "../lib/clock";
import { columnsFor } from "../lib/import";
import { inviteEmailHtml } from "../lib/invite";
import type { AuditLine, Customer, ImportDraft, Person } from "../lib/types";
import { keepTodayPlaces } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-audit-"));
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

function stored() {
  return JSON.parse(readFileSync(process.env.COOPAI_STORE!, "utf8")) as {
    projects: { id: string; datasets: unknown[]; customerId?: string }[];
    customers: Customer[];
    audit?: AuditLine[];
  };
}

function whats(lines: { what: string }[]) {
  return lines.map((line) => line.what);
}

async function readyCustomer(name: string, seats = "4") {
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
  return token;
}

test("the customer log shows who, what, and when for account, people, files, and operators", async () => {
  setClock("2026-12-29T15:00:00.000Z");
  const ada = person("audit-ada", "Ada");
  const sam = person("audit-sam", "Sam");
  const riley = person("audit-riley", "Riley");
  const { store, id } = await readyCustomer("Audit Co");
  const token = await confirmAdmin(store, id, ada);
  const created = await store.createProjectRecord("production", { name: "Audit job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  await keepTodayPlaces(ada, created.id);
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, true);
  const samToken = await store.inviteTokenFor("production", id, sam.email);
  assert.equal((await store.confirmInviteRecord("production", sam, samToken)).ok, true);
  assert.equal((await store.assignProjectsRecord("production", ada, sam.email, [created.id])).ok, true);
  assert.equal((await store.setCustomerRoleRecord("production", ada, sam.email, "admin")).ok, true);
  assert.equal((await store.setCustomerRoleRecord("production", ada, sam.email, "standard")).ok, true);
  assert.equal((await store.assignProjectsRecord("production", ada, sam.email, [created.id])).ok, true);
  assert.equal((await store.assignProjectsRecord("production", ada, sam.email, [])).ok, true);
  assert.equal((await store.beginImport("production", ada, created.id, punch([["1", "Door", "Work Required"]]))).ok, true);
  assert.equal((await store.saveValues("production", ada, created.id, { places: [], statuses: [], trades: [], companies: [] })).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  assert.equal(await store.customerLog("production", sam), null);
  assert.equal((await store.removeCustomerPersonRecord("production", ada, sam.email)).ok, true);
  assert.equal((await store.addOperatorRecord("production", jonathan, { name: riley.name, email: riley.email })).ok, true);
  assert.equal((await store.removeOperatorRecord("production", jonathan, riley.email)).ok, true);

  const operatorLog = await store.operatorCustomerLog("production", jonathan, id);
  assert.ok(operatorLog);
  const lines = operatorLog?.lines ?? [];
  assert.ok(lines.length > 0);
  assert.equal(lines[0]?.who.length ? true : false, true);
  assert.ok(lines.every((line) => line.who && line.what && line.when));
  assert.ok(lines[0]!.at >= lines[lines.length - 1]!.at);
  const seen = whats(lines);
  for (const needed of [
    "Created Audit Co",
    "Changed seats to 4",
    "Changed the start date to 2026-01-01",
    "Changed the end date to 2027-12-31",
    "Sent an invite to audit-ada@example.com",
    "Accepted the invite",
    "Signed in",
    "Sent an invite to audit-sam@example.com",
    "Assigned Audit job to Sam",
    "Changed Sam to Admin",
    "Changed Sam to Standard user",
    "Removed Audit job from Sam",
    "Changed the mapping on Procore punch",
    "Imported punch_2026-12-15.csv",
    "Removed Sam",
    "Added operator Riley",
    "Removed operator Riley",
    "Access denied",
  ]) {
    assert.ok(seen.includes(needed), needed);
  }
  assert.equal(seen.some((line) => line.includes(token) || line.includes(samToken)), false);
  assert.equal(JSON.stringify(lines).includes(token), false);

  const adminLog = await store.customerLog("production", ada);
  assert.ok(adminLog);
  assert.equal(whats(adminLog?.lines ?? []).includes("Added operator Riley"), false);
  assert.ok(whats(adminLog?.lines ?? []).includes("Created Audit Co"));
});

test("an expired invite is logged, and a line older than 12 months is gone", async () => {
  setClock("2026-12-29T15:00:00.000Z");
  const ada = person("expire-ada", "Ada");
  const { store, id } = await readyCustomer("Expire Co");
  assert.equal(
    (await store.inviteCustomerAdminRecord("production", jonathan, id, { name: ada.name, email: ada.email }, "https://coopai.example")).ok,
    true,
  );
  const token = await store.inviteTokenFor("production", id, ada.email);
  assert.equal((await store.setInviteExpiry("production", token, "2026-12-20T00:00:00.000Z")).ok, true);
  const afterExpiry = await store.operatorCustomerLog("production", jonathan, id);
  assert.ok(whats(afterExpiry?.lines ?? []).includes("Invite to expire-ada@example.com expired"));
  assert.equal(JSON.stringify(afterExpiry?.lines ?? []).includes(token), false);

  const saved = stored();
  const old = saved.audit?.find((line) => line.customerId === id);
  assert.ok(old);
  if (!old) return;
  old.at = addMonths(new Date("2026-12-29T15:00:00.000Z"), -13).toISOString();
  writeFileSync(process.env.COOPAI_STORE!, JSON.stringify(saved, null, 2));
  const kept = await store.operatorCustomerLog("production", jonathan, id);
  assert.equal((kept?.lines ?? []).some((line) => line.id === old.id), false);
});

test("log access stays with the operator and that customer's admin", async () => {
  setClock("2026-12-29T15:00:00.000Z");
  const ada = person("wall-ada", "Ada");
  const sam = person("wall-sam", "Sam");
  const bea = person("wall-bea", "Bea");
  const first = await readyCustomer("Wall One");
  await confirmAdmin(first.store, first.id, ada);
  assert.equal((await first.store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, true);
  const samToken = await first.store.inviteTokenFor("production", first.id, sam.email);
  assert.equal((await first.store.confirmInviteRecord("production", sam, samToken)).ok, true);
  const second = await readyCustomer("Wall Two");
  await confirmAdmin(second.store, second.id, bea);

  const adaLog = await first.store.customerLog("production", ada);
  const beaLog = await first.store.customerLog("production", bea);
  assert.ok(adaLog);
  assert.ok(beaLog);
  assert.equal(whats(adaLog?.lines ?? []).includes("Created Wall Two"), false);
  assert.equal(whats(beaLog?.lines ?? []).includes("Created Wall One"), false);
  assert.equal(await first.store.customerLog("production", sam), null);
  assert.equal(await first.store.operatorCustomerLog("production", ada, first.id), null);
  assert.equal(await first.store.operatorCustomerLog("production", ada, second.id), null);
  assert.ok(await first.store.operatorCustomerLog("production", jonathan, first.id));
  assert.ok(await first.store.operatorCustomerLog("production", jonathan, second.id));
  assert.equal(await first.store.projectFor("production", "demo", ada), null);
  await first.store.noteAccessDenied("production", ada, first.id);
  const denied = await first.store.operatorCustomerLog("production", jonathan, first.id);
  assert.ok(whats(denied?.lines ?? []).includes("Access denied"));
});

test("a locked customer keeps the log for the operator, and files deleted after 90 days are logged", async () => {
  setClock("2026-12-29T15:00:00.000Z");
  const ada = person("lock-log-ada", "Ada");
  const { store, id } = await readyCustomer("Lock Log Co");
  await confirmAdmin(store, id, ada);
  const project = await store.createProjectRecord("production", { name: "Lock job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(project.ok, true);
  if (!project.ok) return;
  await keepTodayPlaces(ada, project.id);
  assert.equal((await store.beginImport("production", ada, project.id, punch([["1", "Door", "Work Required"]]))).ok, true);
  assert.equal((await store.acceptImport("production", ada, project.id)).ok, true);
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, id, {
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        seats: "4",
        status: "ended",
      })
    ).ok,
    true,
  );
  assert.equal((await store.subscriptionLock("production", ada))?.sentence, "This subscription has ended.");
  assert.equal(await store.customerLog("production", ada), null);
  assert.equal(await store.customerPeople("production", ada), null);
  assert.ok(await store.operatorCustomerLog("production", jonathan, id));

  setClock("2027-03-29T15:00:00.000Z");
  assert.equal((await store.listProjects("production", ada)).length, 0);
  const after = stored();
  assert.equal(after.projects.find((item) => item.id === project.id)?.datasets.length, 0);
  assert.ok(after.customers.find((customer) => customer.id === id)?.people.some((item) => item.email === ada.email));
  const log = await store.operatorCustomerLog("production", jonathan, id);
  assert.ok(whats(log?.lines ?? []).includes("Deleted files after 90 days"));
});

test("the CoopAI demo still opens, seats still hold, and the invite letter is unchanged", async () => {
  setClock("2026-12-29T15:00:00.000Z");
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  assert.equal((await store.placeOnTestCustomer("production", jonathan)).ok, true);
  assert.equal((await store.projectFor("production", "demo", jonathan))?.name, "Demo job");
  assert.equal(await store.subscriptionLock("production", jonathan), null);
  assert.ok(await store.customerLog("production", jonathan));

  const ada = person("keep-ada", "Ada");
  const lee = person("keep-lee", "Lee");
  const { id } = await readyCustomer("Keep Seats Co", "1");
  await confirmAdmin(store, id, ada);
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: lee.name, email: lee.email, role: "standard" }, "https://coopai.example")).ok, false);
  assert.equal((await store.removeCustomerPersonRecord("production", ada, ada.email)).ok, false);
  const html = inviteEmailHtml({
    name: "Ada",
    email: ada.email,
    company: "Keep Seats Co",
    invitedBy: "Jonathan",
    link: "https://coopai.example/invite/abc",
  });
  assert.match(html, />Accept invite</);
  assert.equal(html.includes("https://coopai.example/invite/abc</p>"), false);
});
