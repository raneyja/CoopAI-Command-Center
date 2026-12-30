import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-roles-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };
const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const sam: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };

test("a standard user sees assigned projects, and Sources stay closed", async () => {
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
            { id: "viewer", sub: "user:viewer", email: "viewer@example.com", name: "Viewer", role: "viewer" },
          ],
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
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  const created = await store.createCustomerAccount("production", jonathan, "North Hall Co");
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, created.id, {
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        seats: "2",
        status: "active",
      })
    ).ok,
    true,
  );
  assert.equal(
    (await store.inviteCustomerAdminRecord("production", jonathan, created.id, { name: "Ada", email: ada.email }, "https://coopai.example")).ok,
    true,
  );
  const adminToken = await store.inviteTokenFor("production", created.id, ada.email);
  assert.equal((await store.confirmInviteRecord("production", ada, adminToken)).ok, true);

  const one = await store.createProjectRecord("production", { name: "Project 1", structureId: "hall", copyFromId: "", person: ada });
  const two = await store.createProjectRecord("production", { name: "Project 2", structureId: "hall", copyFromId: "", person: ada });
  assert.equal(one.ok && two.ok, true);
  if (!one.ok || !two.ok) return;

  assert.equal((await store.invitePeopleRecord("production", ada, one.id, { people: "Lee, lee@example.com", role: "member" })).ok, false);
  assert.equal((await store.invitePeopleRecord("production", ada, one.id, { people: "Lee, lee@example.com", role: "viewer" })).ok, false);
  assert.equal((await store.inviteMemberRecord("production", ada, one.id, { name: "Lee", email: "lee@example.com", role: "member" })).ok, false);
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: "Sam", email: sam.email, role: "standard" }, "https://coopai.example")).ok, true);
  const samToken = await store.inviteTokenFor("production", created.id, sam.email);
  assert.equal((await store.confirmInviteRecord("production", sam, samToken)).ok, true);
  assert.equal((await store.listProjects("production", sam)).length, 0);
  assert.equal((await store.customerSeat("production", sam))?.role, "standard");

  assert.equal((await store.assignProjectsRecord("production", ada, sam.email, [one.id])).ok, true);
  assert.equal((await store.projectFor("production", one.id, sam))?.name, "Project 1");
  assert.equal(await store.projectFor("production", two.id, sam), null);
  assert.equal(await store.roleForProject("production", sam, one.id), "standard");
  assert.equal((await store.createProjectRecord("production", { name: "Sam job", structureId: "hall", copyFromId: "", person: sam })).ok, false);
  assert.equal((await store.beginImport("production", sam, one.id, {
    datasetName: "Procore punch",
    preset: "procore-punch",
    fileName: "punch.csv",
    sheetName: "CSV",
    exportDate: "2026-12-15",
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

  const chatId = await store.writeTurn("production", sam, {
    chatId: "",
    projectId: one.id,
    question: "",
    answer: {
      question: "",
      lead: "The image is attached and cannot be read yet.",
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
    image: "data:image/png;base64,aaa",
    prior: [],
  });
  const saved = await store.readChat("production", sam, chatId);
  assert.equal(saved?.turns[0]?.image, "data:image/png;base64,aaa");
  assert.equal((await store.projectFor("production", one.id, sam))?.datasets.length, 0);
  const nextChat = await store.writeTurn("production", sam, {
    chatId: "",
    projectId: one.id,
    question: "What is open?",
    answer: {
      question: "What is open?",
      lead: "Nothing is open.",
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
  assert.notEqual(nextChat, chatId);
  assert.equal((await store.readChat("production", sam, nextChat))?.turns[0]?.image, undefined);

  assert.equal((await store.projectFor("production", one.id, ada))?.name, "Project 1");
  assert.equal((await store.projectFor("production", two.id, ada))?.name, "Project 2");
  assert.equal(await store.roleForProject("production", ada, two.id), "admin");
  assert.equal((await store.removeCustomerPersonRecord("production", ada, sam.email)).ok, true);
  assert.equal(await store.projectFor("production", one.id, sam), null);
  assert.equal(await store.inviteOnly("production", sam), true);

  assert.equal((await store.projectFor("production", "demo", jonathan))?.name, "Demo job");
  assert.equal(await store.roleForProject("production", { sub: "user:viewer", email: "viewer@example.com", name: "Viewer" }, "demo"), "standard");
  assert.equal(
    (await store.inviteMemberRecord("production", jonathan, "demo", { name: "Lee", email: "lee@example.com", role: "viewer" })).ok,
    false,
  );
  assert.equal((await store.customerSeat("production", jonathan))?.legacy, false);
  assert.equal((await store.customerPeople("production", jonathan))?.people.some((item) => item.email === jonathan.email && item.role === "admin"), true);
  assert.equal(await store.projectFor("production", "demo", ada), null);
  assert.equal(await store.listOperatorCustomers("production", ada), null);
});
