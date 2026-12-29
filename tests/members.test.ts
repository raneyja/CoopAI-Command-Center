import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { inviteMember, removeMember, setMemberRole } from "../lib/members";
import type { Person, Project } from "../lib/types";
import { onCustomer } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-members-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const admin: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const member: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };

function job(): Project {
  return {
    id: "job",
    name: "Job",
    owner: "Ada",
    timeZone: "America/Chicago",
    structureId: "hall-level",
    ranks: ["Hall", "Level"],
    locations: [],
    members: [{ id: "ada", sub: admin.sub, email: admin.email, name: "Ada", role: "admin" }],
    trades: [],
    companies: [],
    questions: [],
  };
}

test("an admin invites a person, and the last admin stays", () => {
  const project = job();
  assert.equal(
    inviteMember(project, { id: "sam", name: "Sam", email: "sam@example.com", role: "viewer", actor: admin }).ok,
    true,
  );
  assert.equal(
    inviteMember(project, { id: "again", name: "Sam", email: "Sam@example.com", role: "member", actor: admin }).ok,
    false,
  );
  const demote = setMemberRole(project, { memberId: "ada", role: "member", actor: admin });
  assert.equal(demote.ok, false);
  if (!demote.ok) assert.equal(demote.code, "need-admin");
  const dropped = removeMember(project, { memberId: "ada", actor: admin });
  assert.equal(dropped.ok, false);
});

test("a viewer cannot change people or places, and another project stays closed", async () => {
  const store = await import("../lib/store");
  await onCustomer(admin, member);
  const created = (await store.createProjectRecord("production", {
    name: "Ada job",
    structureId: "hall",
    copyFromId: "",
    person: admin,
  }));
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(
    (await store.inviteMemberRecord("production", admin, created.id, {
      name: "Sam",
      email: "sam@example.com",
      role: "viewer",
    })).ok,
    true,
  );
  assert.equal((await store.projectFor("production", created.id, member))?.name, "Ada job");
  assert.equal(
    (await store.addPlaceRecord("production", member, created.id, { name: "Hall A", rank: "Hall", parentId: "" })).ok,
    false,
  );
  assert.equal(
    (await store.inviteMemberRecord("production", member, created.id, {
      name: "Lee",
      email: "lee@example.com",
      role: "member",
    })).ok,
    false,
  );
  const outsider: Person = { sub: "user:lee", email: "lee@example.com", name: "Lee" };
  assert.equal((await store.projectFor("production", created.id, outsider)), null);
  assert.equal((await store.listProjects("production", outsider)).length, 0);
  assert.equal((await store.listProjects("production", member)).length, 1);

  const other = (await store.createProjectRecord("production", {
    name: "Sam job",
    structureId: "hall",
    copyFromId: "",
    person: member,
  }));
  assert.equal(other.ok, true);
  if (!other.ok) return;
  assert.equal((await store.projectFor("production", other.id, admin)), null);
});
