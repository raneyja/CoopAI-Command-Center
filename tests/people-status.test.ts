import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-people-status-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");
process.env.COOPAI_SIGNIN = "on";

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };

function person(tag: string, name: string): Person {
  return { sub: `user:${tag}`, email: `${tag}@example.com`, name };
}

writeFileSync(process.env.COOPAI_STORE!, JSON.stringify({ projects: [], founder: jonathan, operators: [jonathan] }));

async function readyCustomer(name: string, seats: string) {
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  const created = await store.createCustomerAccount("production", jonathan, name);
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error("customer");
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, created.id, {
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        seats,
        status: "active",
      })
    ).ok,
    true,
  );
  return { store, id: created.id };
}

async function confirm(store: typeof import("../lib/store"), customerId: string, who: Person) {
  const token = await store.inviteTokenFor("production", customerId, who.email);
  assert.equal((await store.confirmInviteRecord("production", who, token)).ok, true);
}

test("people and invites show Invited, Active, Suspended, Revoked, or Expired", async () => {
  const ada = person("status-ada", "Ada");
  const sam = person("status-sam", "Sam");
  const { store, id } = await readyCustomer("Status Co", "4");
  assert.equal((await store.inviteCustomerAdminRecord("production", jonathan, id, { name: ada.name, email: ada.email }, "https://coopai.example")).ok, true);
  let listed = await store.operatorCustomer("production", jonathan, id);
  assert.equal(listed?.invites.length, 1);
  await confirm(store, id, ada);
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, true);
  const people = await store.customerPeople("production", ada);
  assert.equal(people?.people.find((item) => item.email === ada.email)?.status, "active");
  assert.equal(people?.invites.find((item) => item.email === sam.email)?.status, "invited");
  const token = await store.inviteTokenFor("production", id, sam.email);
  assert.equal((await store.setInviteExpiry("production", token, "2020-01-01T00:00:00.000Z")).ok, true);
  const expired = await store.customerPeople("production", ada);
  assert.equal(expired?.invites.find((item) => item.email === sam.email)?.status, "expired");
  assert.equal(expired?.seatsUsed, 1);
});

test("suspend ends access, frees the seat, and restore needs a free seat", async () => {
  const ada = person("suspend-ada", "Ada");
  const sam = person("suspend-sam", "Sam");
  const { store, id } = await readyCustomer("Suspend Co", "2");
  assert.equal((await store.inviteCustomerAdminRecord("production", jonathan, id, { name: ada.name, email: ada.email }, "https://coopai.example")).ok, true);
  await confirm(store, id, ada);
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, true);
  await confirm(store, id, sam);
  assert.equal((await store.customerPeople("production", ada))?.seatsUsed, 2);
  assert.equal((await store.suspendCustomerPersonRecord("production", ada, sam.email)).ok, true);
  assert.equal(await store.customerSeat("production", sam), null);
  assert.equal((await store.listProjectShells("production", sam)).length, 0);
  const listed = await store.customerPeople("production", ada);
  assert.equal(listed?.people.find((item) => item.email === sam.email)?.status, "suspended");
  assert.equal(listed?.seatsUsed, 1);
  const log = await store.customerLog("production", ada);
  assert.equal(log?.lines.some((line) => line.action === "person-suspend" && line.targetEmail === sam.email), true);
  assert.equal((await store.restoreCustomerPersonRecord("production", ada, sam.email)).ok, true);
  assert.equal((await store.customerSeat("production", sam))?.role, "standard");
});

test("revoke keeps the person behind the revoked status and a new invite starts with no projects", async () => {
  const ada = person("revoke-ada", "Ada");
  const sam = person("revoke-sam", "Sam");
  const { store, id } = await readyCustomer("Revoke Co", "3");
  assert.equal((await store.inviteCustomerAdminRecord("production", jonathan, id, { name: ada.name, email: ada.email }, "https://coopai.example")).ok, true);
  await confirm(store, id, ada);
  const project = await store.createProjectRecord("production", { name: "Hall job", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(project.ok, true);
  if (!project.ok) return;
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, true);
  await confirm(store, id, sam);
  assert.equal((await store.assignProjectsRecord("production", ada, sam.email, [project.id])).ok, true);
  assert.equal((await store.revokeCustomerPersonRecord("production", ada, sam.email)).ok, true);
  assert.equal(await store.customerSeat("production", sam), null);
  const listed = await store.customerPeople("production", ada);
  assert.equal(listed?.people.find((item) => item.email === sam.email)?.status, "revoked");
  assert.equal(listed?.seatsUsed, 1);
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, true);
  await confirm(store, id, sam);
  const back = await store.customerPeople("production", ada);
  assert.deepEqual(back?.people.find((item) => item.email === sam.email)?.projectIds, []);
  assert.equal((await store.listProjectShells("production", sam)).length, 0);
});

test("a revoked email may join a different customer", async () => {
  const ada = person("move-ada", "Ada");
  const bea = person("move-bea", "Bea");
  const sam = person("move-sam", "Sam");
  const first = await readyCustomer("First Co", "3");
  assert.equal((await first.store.inviteCustomerAdminRecord("production", jonathan, first.id, { name: ada.name, email: ada.email }, "https://coopai.example")).ok, true);
  await confirm(first.store, first.id, ada);
  assert.equal((await first.store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, true);
  await confirm(first.store, first.id, sam);
  assert.equal((await first.store.revokeCustomerPersonRecord("production", ada, sam.email)).ok, true);
  const second = await readyCustomer("Second Co", "2");
  assert.equal((await second.store.inviteCustomerAdminRecord("production", jonathan, second.id, { name: bea.name, email: bea.email }, "https://coopai.example")).ok, true);
  await confirm(second.store, second.id, bea);
  assert.equal((await second.store.inviteCustomerPersonRecord("production", bea, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, true);
  await confirm(second.store, second.id, sam);
  assert.equal((await second.store.customerSeat("production", sam))?.name, "Second Co");
});

test("the last active admin cannot be suspended, revoked, or demoted, including when two actions race", async () => {
  const ada = person("last-ada", "Ada");
  const bea = person("last-bea", "Bea");
  const { store, id } = await readyCustomer("Last Co", "3");
  assert.equal((await store.inviteCustomerAdminRecord("production", jonathan, id, { name: ada.name, email: ada.email }, "https://coopai.example")).ok, true);
  await confirm(store, id, ada);
  assert.equal((await store.suspendCustomerPersonRecord("production", ada, ada.email)).ok, false);
  assert.equal((await store.revokeCustomerPersonRecord("production", ada, ada.email)).ok, false);
  assert.equal((await store.setCustomerRoleRecord("production", ada, ada.email, "standard")).ok, false);
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: bea.name, email: bea.email, role: "admin" }, "https://coopai.example")).ok, true);
  await confirm(store, id, bea);
  const raced = await Promise.all([
    store.suspendCustomerPersonRecord("production", ada, ada.email),
    store.suspendCustomerPersonRecord("production", bea, bea.email),
  ]);
  assert.equal(raced.filter((item) => item.ok).length, 1);
  const listed = await store.operatorCustomer("production", jonathan, id);
  const activeAdmins = (listed?.people ?? []).filter((item) => item.status !== "suspended" && item.status !== "revoked" && item.role !== "standard");
  assert.equal(activeAdmins.length, 1);
});

test("a customer admin cannot undo or re-invite a person CoopAI suspended or revoked", async () => {
  const ada = person("held-ada", "Ada");
  const sam = person("held-sam", "Sam");
  const { store, id } = await readyCustomer("Held Co", "3");
  assert.equal((await store.inviteCustomerAdminRecord("production", jonathan, id, { name: ada.name, email: ada.email }, "https://coopai.example")).ok, true);
  await confirm(store, id, ada);
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, true);
  await confirm(store, id, sam);
  const raw = JSON.parse(readFileSync(process.env.COOPAI_STORE!, "utf8")) as {
    customers: { id: string; people: { email: string; status?: string; heldBy?: string }[] }[];
  };
  const customer = raw.customers.find((item) => item.id === id);
  const seat = customer?.people.find((item) => item.email === sam.email);
  assert.ok(seat);
  seat!.status = "suspended";
  seat!.heldBy = "vendor";
  writeFileSync(process.env.COOPAI_STORE!, JSON.stringify(raw));
  assert.equal((await store.restoreCustomerPersonRecord("production", ada, sam.email)).ok, false);
  assert.equal((await store.revokeCustomerPersonRecord("production", ada, sam.email)).ok, false);
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, false);
  seat!.status = "revoked";
  writeFileSync(process.env.COOPAI_STORE!, JSON.stringify(raw));
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, false);
});

test("with the switch off, suspend stays closed and remove still deletes the person", async () => {
  process.env.COOPAI_SIGNIN = "";
  const ada = person("off-ada", "Ada");
  const sam = person("off-sam", "Sam");
  const { store, id } = await readyCustomer("Off Co", "3");
  assert.equal((await store.inviteCustomerAdminRecord("production", jonathan, id, { name: ada.name, email: ada.email }, "https://coopai.example")).ok, true);
  await confirm(store, id, ada);
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, true);
  await confirm(store, id, sam);
  assert.equal((await store.suspendCustomerPersonRecord("production", ada, sam.email)).ok, false);
  assert.equal((await store.removeCustomerPersonRecord("production", ada, sam.email)).ok, true);
  const listed = await store.customerPeople("production", ada);
  assert.equal(listed?.people.some((item) => item.email === sam.email), false);
  process.env.COOPAI_SIGNIN = "on";
});
