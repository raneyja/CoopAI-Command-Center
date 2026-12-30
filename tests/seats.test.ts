import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { noticeText } from "../lib/notices";
import { customerLine, seatsUsedLine } from "../lib/operators";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-seats-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };

function person(tag: string, name: string): Person {
  return { sub: `user:${tag}`, email: `${tag}@example.com`, name };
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
        datasets: [],
        dashboards: [],
        draft: null,
      },
    ],
  }),
);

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

async function confirmAdmin(store: typeof import("../lib/store"), customerId: string, person: Person) {
  assert.equal(
    (await store.inviteCustomerAdminRecord("production", jonathan, customerId, { name: person.name, email: person.email }, "https://coopai.example")).ok,
    true,
  );
  const token = await store.inviteTokenFor("production", customerId, person.email);
  assert.equal((await store.confirmInviteRecord("production", person, token)).ok, true);
}

test("seats used count people and pending invites, and a full customer refuses the next invite", async () => {
  const ada = person("seat-ada", "Ada");
  const sam = person("seat-sam", "Sam");
  const { store, id } = await readyCustomer("Seat Co", "1");
  assert.equal((await store.operatorCustomer("production", jonathan, id))?.seatsUsed, 0);
  assert.equal(
    (await store.inviteCustomerAdminRecord("production", jonathan, id, { name: ada.name, email: ada.email }, "https://coopai.example")).ok,
    true,
  );
  const afterInvite = await store.operatorCustomer("production", jonathan, id);
  assert.equal(afterInvite?.seatsUsed, 1);
  assert.equal(afterInvite?.subscription.seats, 1);
  const refused = await store.inviteCustomerAdminRecord("production", jonathan, id, { name: sam.name, email: sam.email }, "https://coopai.example");
  assert.equal(refused.ok, false);
  if (!refused.ok) {
    assert.equal(refused.code, "seats-used");
    assert.equal(noticeText({ n: refused.code }), "The seats are used.");
  }
  assert.equal((await store.operatorCustomer("production", jonathan, id))?.invites.length, 1);

  const token = await store.inviteTokenFor("production", id, ada.email);
  assert.equal((await store.confirmInviteRecord("production", ada, token)).ok, true);
  const listed = await store.customerPeople("production", ada);
  assert.equal(listed?.seatsUsed, 1);
  assert.equal(listed?.seatsBought, 1);
  assert.equal(seatsUsedLine(listed?.seatsUsed ?? 0, listed?.seatsBought ?? 0), "1 of 1 seat used.");
  const next = await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example");
  assert.equal(next.ok, false);
  if (!next.ok) assert.equal(next.code, "seats-used");
});

test("cancel frees a pending seat, and the old link stops working", async () => {
  const ada = person("cancel-ada", "Ada");
  const sam = person("cancel-sam", "Sam");
  const lee = person("cancel-lee", "Lee");
  const { store, id } = await readyCustomer("Cancel Co", "2");
  await confirmAdmin(store, id, ada);
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok,
    true,
  );
  assert.equal((await store.customerPeople("production", ada))?.seatsUsed, 2);
  const blocked = await store.inviteCustomerPersonRecord("production", ada, { name: lee.name, email: lee.email, role: "standard" }, "https://coopai.example");
  assert.equal(blocked.ok, false);
  const inviteId = (await store.customerPeople("production", ada))?.invites[0]?.id ?? "";
  const token = await store.inviteTokenFor("production", id, sam.email);
  assert.equal((await store.cancelCustomerPersonInviteRecord("production", ada, inviteId)).ok, true);
  assert.equal((await store.customerPeople("production", ada))?.seatsUsed, 1);
  assert.equal((await store.readInviteConfirm("production", token)).status, "missing");
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", ada, { name: lee.name, email: lee.email, role: "standard" }, "https://coopai.example")).ok,
    true,
  );
});

test("an expired invite frees the seat, stays on the list, and resend is refused when no seat is free", async () => {
  const ada = person("expire-ada", "Ada");
  const sam = person("expire-sam", "Sam");
  const lee = person("expire-lee", "Lee");
  const { store, id } = await readyCustomer("Expire Co", "2");
  await confirmAdmin(store, id, ada);
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok,
    true,
  );
  const first = await store.inviteTokenFor("production", id, sam.email);
  assert.equal((await store.setInviteExpiry("production", first, "2020-01-01T00:00:00.000Z")).ok, true);
  assert.equal((await store.customerPeople("production", ada))?.seatsUsed, 1);
  assert.equal((await store.customerPeople("production", ada))?.invites.length, 1);
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", ada, { name: lee.name, email: lee.email, role: "standard" }, "https://coopai.example")).ok,
    true,
  );
  assert.equal((await store.customerPeople("production", ada))?.seatsUsed, 2);
  const inviteId = (await store.customerPeople("production", ada))?.invites.find((invite) => invite.email === sam.email)?.id ?? "";
  const resent = await store.resendCustomerPersonInviteRecord("production", ada, inviteId, "https://coopai.example");
  assert.equal(resent.ok, false);
  if (!resent.ok) assert.equal(resent.code, "seats-used");
  assert.equal((await store.inviteTokenFor("production", id, sam.email)), first);
});

test("resend of a pending invite does not take a second seat", async () => {
  const ada = person("resend-ada", "Ada");
  const sam = person("resend-sam", "Sam");
  const { store, id } = await readyCustomer("Resend Co", "2");
  await confirmAdmin(store, id, ada);
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok,
    true,
  );
  const inviteId = (await store.customerPeople("production", ada))?.invites[0]?.id ?? "";
  assert.equal((await store.resendCustomerPersonInviteRecord("production", ada, inviteId, "https://coopai.example")).ok, true);
  assert.equal((await store.customerPeople("production", ada))?.seatsUsed, 2);
});

test("lowering seats below seats used is refused, and the saved count stays", async () => {
  const ada = person("cut-ada", "Ada");
  const sam = person("cut-sam", "Sam");
  const { store, id } = await readyCustomer("Cut Co", "2");
  await confirmAdmin(store, id, ada);
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok,
    true,
  );
  const cut = await store.saveSubscriptionRecord("production", jonathan, id, {
    startDate: "2026-01-01",
    endDate: "2026-12-31",
    seats: "1",
    status: "active",
  });
  assert.equal(cut.ok, false);
  if (!cut.ok) {
    assert.equal(cut.code, "seats-cut");
    assert.equal(noticeText({ n: cut.code }), "The seats already used cannot be cut.");
  }
  assert.equal((await store.operatorCustomer("production", jonathan, id))?.subscription.seats, 2);
});

test("the last admin cannot be removed or changed to a standard user", async () => {
  const ada = person("admin-ada", "Ada");
  const sam = person("admin-sam", "Sam");
  const { store, id } = await readyCustomer("Admin Co", "2");
  await confirmAdmin(store, id, ada);
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok,
    true,
  );
  const token = await store.inviteTokenFor("production", id, sam.email);
  assert.equal((await store.confirmInviteRecord("production", sam, token)).ok, true);

  const removed = await store.removeCustomerPersonRecord("production", ada, ada.email);
  assert.equal(removed.ok, false);
  if (!removed.ok) {
    assert.equal(removed.code, "need-customer-admin");
    assert.equal(noticeText({ n: removed.code }), "This customer needs an admin.");
  }
  const changed = await store.setCustomerRoleRecord("production", ada, ada.email, "standard");
  assert.equal(changed.ok, false);
  if (!changed.ok) assert.equal(changed.code, "need-customer-admin");
  assert.equal((await store.customerSeat("production", ada))?.role, "admin");
  assert.equal((await store.removeCustomerPersonRecord("production", ada, sam.email)).ok, true);
  assert.equal(await store.inviteOnly("production", sam), true);
  assert.equal((await store.customerPeople("production", ada))?.seatsUsed, 1);
});

test("an operator can invite a new admin when the customer has no admin and a seat is free", async () => {
  const ada = person("gone-ada", "Ada");
  const sam = person("gone-sam", "Sam");
  const { store, id } = await readyCustomer("Gone Co", "1");
  assert.equal((await store.operatorCustomer("production", jonathan, id))?.hasAdmin, false);
  assert.equal(
    (await store.inviteCustomerAdminRecord("production", jonathan, id, { name: ada.name, email: ada.email }, "https://coopai.example")).ok,
    true,
  );
  const inviteId = (await store.operatorCustomer("production", jonathan, id))?.invites[0]?.id ?? "";
  const token = await store.inviteTokenFor("production", id, ada.email);
  assert.equal((await store.cancelCustomerInviteRecord("production", jonathan, id, inviteId)).ok, true);
  assert.equal((await store.readInviteConfirm("production", token)).status, "missing");
  assert.equal((await store.operatorCustomer("production", jonathan, id))?.seatsUsed, 0);
  assert.equal(
    (await store.inviteCustomerAdminRecord("production", jonathan, id, { name: sam.name, email: sam.email }, "https://coopai.example")).ok,
    true,
  );
});

test("the CoopAI test customer keeps its people, and the demo still opens", async () => {
  const store = await import("../lib/store");
  assert.equal((await store.projectFor("production", "demo", jonathan))?.name, "Demo job");
  assert.equal(await store.roleForProject("production", jonathan, "demo"), "admin");
  assert.equal(
    (await store.inviteMemberRecord("production", jonathan, "demo", { name: "Viewer", email: "viewer@example.com", role: "viewer" })).ok,
    false,
  );
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", jonathan, { name: "Viewer", email: "viewer@example.com", role: "standard" }, "https://coopai.example")).ok,
    true,
  );
  assert.equal((await store.customerPeople("production", jonathan))?.seatLimit, false);
  assert.equal(
    customerLine({ status: "active", seatsUsed: 3, seats: 10, people: 2, invites: 1 }),
    "Active · 3 of 10 seats used · 2 people · 1 invite",
  );
  assert.equal(seatsUsedLine(3, 10), "3 of 10 seats used.");
});
