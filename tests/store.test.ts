import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { noticeText } from "../lib/notices";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

test("places stay on their own project, and a copy does not bring places across", async () => {
  const store = await import("../lib/store");
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      projects: [
        {
          id: "source",
          name: "Source job",
          owner: "Ada",
          timeZone: "America/Chicago",
          structureId: "hall-level",
          ranks: ["Hall", "Level"],
          locations: [{ id: "h", name: "Hall B", rank: "Hall", parentId: null }],
          members: [{ id: "ada", sub: "user:ada", email: "ada@example.com", name: "Ada", role: "admin" }],
          trades: ["Electrical"],
          companies: ["Northline"],
          questions: ["What is open?"],
        },
      ],
    }),
  );

  const ada = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
  const created = store.createProjectRecord("production", {
    name: "New job",
    structureId: "hall-level",
    copyFromId: "source",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const copy = store.projectFor("production", created.id, ada);
  assert.deepEqual(copy?.trades, ["Electrical"]);
  assert.deepEqual(copy?.companies, ["Northline"]);
  assert.deepEqual(copy?.locations, []);
  assert.deepEqual(copy?.questions, []);

  assert.equal(
    store.addPlaceRecord("production", ada, created.id, { name: "Hall B", rank: "Hall", parentId: "" }).ok,
    true,
  );
  const source = store.projectFor("production", "source", ada);
  const next = store.projectFor("production", created.id, ada);
  assert.equal(source?.locations.length, 1);
  assert.equal(next?.locations.length, 1);
  assert.notEqual(source?.locations[0].id, next?.locations[0].id);
});

test("a write that cannot be saved stays a notice", async () => {
  const store = await import("../lib/store");
  const saved = process.env.COOPAI_STORE;
  process.env.COOPAI_STORE = "/dev/null/store.json";
  const result = store.createProjectRecord("production", {
    name: "Blocked",
    structureId: "hall-level",
    copyFromId: "",
    person: { sub: "user:ada", email: "ada@example.com", name: "Ada" },
  });
  process.env.COOPAI_STORE = saved;
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.code, "not-created");
  assert.equal(noticeText({ n: "not-created" }), "The project was not created.");
});

