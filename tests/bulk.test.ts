import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { noticeText } from "../lib/notices";
import type { Person } from "../lib/types";
import { onCustomer } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-bulk-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

test("one paste adds trades and companies, and a duplicate does not reject the rest", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "East Job",
    structureId: "hall-level",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const trades = await store.addProjectName(
    "production",
    ada,
    created.id,
    "trades",
    "Electrical, Concrete, Plumbing",
  );
  assert.deepEqual(trades, { ok: true, added: 3, skipped: 0 });

  const again = await store.addProjectName(
    "production",
    ada,
    created.id,
    "trades",
    "electrical\nDrywall,  , " + "x".repeat(81),
  );
  assert.deepEqual(again, { ok: true, added: 1, skipped: 2 });

  const companies = await store.addProjectName(
    "production",
    ada,
    created.id,
    "companies",
    "Northline\nGranite, Redline",
  );
  assert.deepEqual(companies, { ok: true, added: 3, skipped: 0 });

  const none = await store.addProjectName("production", ada, created.id, "trades", "Electrical, Concrete");
  assert.equal(none.ok, false);
  if (!none.ok) assert.equal(none.code, "dup-trade");

  const project = await store.projectFor("production", created.id, ada);
  assert.deepEqual(project?.trades, ["Electrical", "Concrete", "Plumbing", "Drywall"]);
  assert.deepEqual(project?.companies, ["Northline", "Granite", "Redline"]);
});

test("one paste adds rooms under the chosen parent, and a sibling name is skipped", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "West Job",
    structureId: "hall-level",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const hall = await store.addPlaceRecord("production", ada, created.id, {
    name: "Hall A",
    rank: "Hall",
    parentId: "",
  });
  assert.equal(hall.ok, true);
  const project = await store.projectFor("production", created.id, ada);
  const parent = project?.locations.find((place) => place.name === "Hall A");
  assert.ok(parent);

  const rooms = await store.addPlaceRecord("production", ada, created.id, {
    name: "North\nSouth, North",
    rank: "Level",
    parentId: parent.id,
  });
  assert.deepEqual(rooms, { ok: true, added: 2, skipped: 1 });

  const saved = await store.projectFor("production", created.id, ada);
  const children = saved?.locations.filter((place) => place.parentId === parent.id).map((place) => place.name);
  assert.deepEqual(children, ["North", "South"]);
  assert.equal(saved?.locations.filter((place) => place.rank === "Hall").length, 1);
});

test("project Settings no longer invite people by paste", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "People Job",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const people = await store.invitePeopleRecord("production", ada, created.id, {
    people: "Raney, Jonathan, jonathan@example.com\nAda Lopez, ada@example.com\nNo email here\nLee, not-an-email",
    role: "member",
  });
  assert.equal(people.ok, false);
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", ada, { name: "Sam Ruiz", email: "sam@example.com", role: "standard" }, "https://coopai.example")).ok,
    true,
  );
  const listed = await store.customerPeople("production", ada);
  assert.equal(listed?.invites.some((invite) => invite.email === "sam@example.com" && invite.role === "standard"), true);
});

test("the page says how many were added, and says when some were skipped", () => {
  assert.equal(noticeText({ n: "added", added: "3", skipped: "0", what: "trade" }), "3 trades were added.");
  assert.equal(
    noticeText({ n: "added", added: "2", skipped: "1", what: "company" }),
    "2 companies were added, and 1 was skipped.",
  );
  assert.equal(noticeText({ n: "added", added: "2", skipped: "0", what: "place" }), "2 places were added.");
  assert.equal(
    noticeText({ n: "added", added: "1", skipped: "1", what: "person" }),
    "1 person was added, and 1 was skipped.",
  );
  assert.equal(noticeText({ n: "dup-trade" }), "That trade is already on this project.");
  assert.equal(noticeText({ n: "need-email" }), "Enter an email.");
});
