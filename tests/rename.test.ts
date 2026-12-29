import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Person } from "../lib/types";
import { onCustomer } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-rename-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const sam: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };

test("renaming a trade or a company keeps the file match and the imported record", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Rename job",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addProjectName("production", ada, created.id, "trades", "Electrical")).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "companies", "Granit Ridge Precast")).ok, true);
  assert.equal((await store.addProjectName("production", ada, created.id, "companies", "Northline")).ok, true);
  const started = await store.beginImport("production", ada, created.id, {
    datasetName: "Punch",
    preset: "procore-punch",
    fileName: "punch_list.csv",
    sheetName: "CSV",
    exportDate: "2026-12-15",
    dateOrder: "mdy",
    headers: ["#", "Status", "Trade", "Assignee Company"],
    rows: [["1", "Open", "Elec", "Granit"]],
    columns: [
      { header: "#", use: "number" },
      { header: "Status", use: "status" },
      { header: "Trade", use: "trade" },
      { header: "Assignee Company", use: "company" },
    ],
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  });
  assert.equal(started.ok, true);
  assert.equal(
    (
      await store.saveValues("production", ada, created.id, {
        places: [],
        statuses: [{ raw: "Open", to: "open" }],
        trades: [{ raw: "Elec", to: "Electrical" }],
        companies: [{ raw: "Granit", to: "Granit Ridge Precast" }],
      })
    ).ok,
    true,
  );
  assert.equal((await store.acceptImport("production", ada, created.id, { oneTrade: true })).ok, true);

  assert.equal((await store.renameProjectName("production", ada, created.id, "trades", "Electrical", "Electrical work")).ok, true);
  assert.equal(
    (await store.renameProjectName("production", ada, created.id, "companies", "Granit Ridge Precast", "Granite Ridge Precast")).ok,
    true,
  );
  const project = await store.projectFor("production", created.id, ada);
  assert.deepEqual(project?.trades, ["Electrical work"]);
  assert.deepEqual(project?.companies, ["Granite Ridge Precast", "Northline"]);
  const record = project?.datasets[0]?.versions[0]?.records[0];
  assert.equal(record?.trade, "Electrical work");
  assert.equal(record?.company, "Granite Ridge Precast");
  assert.equal(project?.datasets[0]?.trades[0]?.to, "Electrical work");
  assert.equal(project?.datasets[0]?.companies[0]?.to, "Granite Ridge Precast");

  const dup = await store.renameProjectName("production", ada, created.id, "companies", "Northline", "granite ridge precast");
  assert.equal(dup.ok, false);
  if (!dup.ok) assert.equal(dup.code, "dup-company");
  const blank = await store.renameProjectName("production", ada, created.id, "trades", "Electrical work", "  ");
  assert.equal(blank.ok, false);
  if (!blank.ok) assert.equal(blank.code, "need-trade-name");
});

test("a place rename keeps the match, and the same name can sit under another parent", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Place job",
    structureId: "hall-level",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Hall A", rank: "Hall", parentId: "" })).ok, true);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Hall B", rank: "Hall", parentId: "" })).ok, true);
  const project = await store.projectFor("production", created.id, ada);
  const hallA = project?.locations.find((place) => place.name === "Hall A")?.id ?? "";
  const hallB = project?.locations.find((place) => place.name === "Hall B")?.id ?? "";
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Floor 1", rank: "Level", parentId: hallA })).ok, true);
  assert.equal((await store.addPlaceRecord("production", ada, created.id, { name: "Floor 1", rank: "Level", parentId: hallB })).ok, true);
  const withFloors = await store.projectFor("production", created.id, ada);
  const floorA = withFloors?.locations.find((place) => place.name === "Floor 1" && place.parentId === hallA)?.id ?? "";
  assert.equal((await store.renamePlaceRecord("production", ada, created.id, floorA, "Level 1")).ok, true);
  const renamed = await store.projectFor("production", created.id, ada);
  assert.equal(renamed?.locations.find((place) => place.id === floorA)?.name, "Level 1");
  assert.equal(renamed?.locations.filter((place) => place.name === "Floor 1").length, 1);
  const clash = await store.renamePlaceRecord("production", ada, created.id, hallB, "Hall A");
  assert.equal(clash.ok, false);
  if (!clash.ok) assert.equal(clash.code, "dup-place");
});

test("renaming a member keeps the email and the role", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "People job",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(
    (await store.inviteMemberRecord("production", ada, created.id, { name: "Sam", email: "sam@example.com", role: "viewer" })).ok,
    true,
  );
  const project = await store.projectFor("production", created.id, ada);
  const member = project?.members.find((item) => item.email === "sam@example.com");
  assert.ok(member);
  assert.equal((await store.renameMemberRecord("production", ada, created.id, { memberId: member.id, name: "Sam Ruiz" })).ok, true);
  const saved = await store.projectFor("production", created.id, ada);
  const renamed = saved?.members.find((item) => item.id === member.id);
  assert.equal(renamed?.name, "Sam Ruiz");
  assert.equal(renamed?.email, "sam@example.com");
  assert.equal(renamed?.role, "viewer");
  const blocked = await store.renameMemberRecord("production", sam, created.id, { memberId: member.id, name: "Sam" });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.code, "admin-only");
});
