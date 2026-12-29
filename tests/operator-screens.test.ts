import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { noticeText } from "../lib/notices";
import { customerLine, subscriptionLine } from "../lib/operators";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-operator-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };
const operator: Person = { sub: "user:operator", email: "operator@example.com", name: "Riley" };
const admin: Person = { sub: "user:admin", email: "admin@example.com", name: "Ada" };
const outsider: Person = { sub: "user:outsider", email: "outsider@example.com", name: "Outsider" };

test("Jonathan creates a customer, sets the subscription, and invites the first admin", async () => {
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
          datasets: [],
          dashboards: [{ id: "demo-board", name: "Demo board", owner: "Jonathan", charts: [] }],
          draft: null,
        },
      ],
    }),
  );
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  assert.equal((await store.operatorAccess("production", jonathan)).operator, true);
  assert.equal((await store.operatorAccess("production", jonathan)).founder, true);
  assert.equal((await store.operatorAccess("production", admin)).operator, false);

  const created = await store.createCustomerAccount("production", jonathan, "North Hall Co");
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const listed = await store.listOperatorCustomers("production", jonathan);
  assert.equal(listed?.some((customer) => customer.name === "North Hall Co"), true);
  assert.equal(listed?.some((customer) => customer.name === "CoopAI test customer"), true);

  const empty = await store.operatorCustomer("production", jonathan, created.id);
  assert.equal(empty?.people.length, 0);
  assert.equal(empty?.hasAdmin, false);
  assert.equal((await store.listProjects("production", jonathan)).some((project) => project.name === "Demo job"), true);
  assert.equal((await store.listProjects("production", jonathan)).some((project) => project.customerId === created.id), false);

  const saved = await store.saveSubscriptionRecord("production", jonathan, created.id, {
    startDate: "2026-01-01",
    endDate: "2026-12-31",
    seats: "12",
    status: "active",
  });
  assert.equal(saved.ok, true);
  const afterSave = await store.operatorCustomer("production", jonathan, created.id);
  assert.equal(afterSave?.subscription.startDate, "2026-01-01");
  assert.equal(afterSave?.subscription.endDate, "2026-12-31");
  assert.equal(afterSave?.subscription.seats, 12);
  assert.equal(afterSave?.subscription.status, "active");

  const invited = await store.inviteCustomerAdminRecord("production", jonathan, created.id, {
    name: "Ada",
    email: admin.email,
  });
  assert.equal(invited.ok, true);
  const afterInvite = await store.operatorCustomer("production", jonathan, created.id);
  assert.equal(afterInvite?.invites[0]?.email, admin.email);
  assert.equal(afterInvite?.people.length, 0);

  const token = await store.inviteTokenFor("production", created.id, admin.email);
  assert.equal((await store.confirmInviteRecord("production", admin, token)).ok, true);
  const job = await store.createProjectRecord("production", {
    name: "North Job",
    structureId: "hall",
    copyFromId: "",
    person: admin,
  });
  assert.equal(job.ok, true);
  if (!job.ok) return;

  assert.equal(await store.projectFor("production", job.id, jonathan), null);
  assert.equal(await store.projectFor("production", job.id, operator), null);
  assert.equal((await store.listProjects("production", admin)).some((project) => project.name === "Demo job"), false);
  assert.equal((await store.listProjects("production", admin)).some((project) => project.name === "North Job"), true);
  assert.equal((await store.projectFor("production", "demo", jonathan))?.dashboards.some((item) => item.id === "demo-board"), true);
  assert.equal(await store.projectFor("production", "demo", jonathan).then((project) => project?.name), "Demo job");
  assert.equal(await store.listOperatorCustomers("production", admin), null);
  assert.equal((await store.createCustomerAccount("production", admin, "Other Co")).ok, false);
});

test("an operator can manage a customer and cannot add operators", async () => {
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  assert.equal((await store.addOperatorRecord("production", jonathan, { name: "Riley", email: operator.email })).ok, true);
  assert.equal((await store.operatorAccess("production", operator)).operator, true);
  assert.equal((await store.operatorAccess("production", operator)).founder, false);

  const created = await store.createCustomerAccount("production", operator, "West Co");
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", operator, created.id, {
        startDate: "2026-02-01",
        endDate: "2027-02-01",
        seats: "4",
        status: "suspended",
      })
    ).ok,
    true,
  );
  assert.equal(
    (await store.inviteCustomerAdminRecord("production", operator, created.id, { name: "Blair", email: "blair@example.com" })).ok,
    true,
  );
  assert.equal((await store.addOperatorRecord("production", operator, { name: "Sam", email: "sam@example.com" })).ok, false);
  assert.equal((await store.removeOperatorRecord("production", operator, operator.email)).ok, false);
  assert.equal((await store.removeOperatorRecord("production", jonathan, operator.email)).ok, true);
  assert.equal((await store.operatorAccess("production", operator)).operator, false);
  assert.equal(await store.listOperatorCustomers("production", outsider), null);
});

test("an operator can invite a new admin when the customer has no admin left", async () => {
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  const created = await store.createCustomerAccount("production", jonathan, "Empty Co");
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.operatorCustomer("production", jonathan, created.id))?.hasAdmin, false);
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, created.id, {
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        seats: "1",
        status: "active",
      })
    ).ok,
    true,
  );
  assert.equal(
    (await store.inviteCustomerAdminRecord("production", jonathan, created.id, { name: "Casey", email: "casey@example.com" })).ok,
    true,
  );
});

test("operator save sentences stay plain, and the closed subscription line names the dates, status, and seats", () => {
  assert.equal(noticeText({ n: "customer-created" }), "The customer was created.");
  assert.equal(noticeText({ n: "subscription-saved" }), "The subscription was saved.");
  assert.equal(noticeText({ n: "operator-added" }), "The operator was added.");
  assert.equal(noticeText({ n: "operator-removed" }), "The operator was removed.");
  assert.equal(noticeText({ n: "invite-sent" }), "The invite was sent.");
  assert.equal(noticeText({ n: "invite-resent" }), "The invite was sent again.");
  assert.equal(noticeText({ n: "invite-saved" }), "The invite was saved and the email did not send.");
  assert.equal(
    subscriptionLine({ startDate: "2026-12-29", endDate: "2027-12-29", seats: 1, status: "active" }),
    "Dec 29, 2026 to Dec 29, 2027 · Active · 1 seat",
  );
  assert.equal(
    customerLine({ status: "active", seatsUsed: 1, seats: 1, people: 0, invites: 1 }),
    "Active · 1 of 1 seat used · 0 people · 1 invite",
  );
});
