import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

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
  const created = (await store.createProjectRecord("production", {
    name: "New job",
    structureId: "hall-level",
    copyFromId: "source",
    person: ada,
  }));
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const copy = (await store.projectFor("production", created.id, ada));
  assert.deepEqual(copy?.trades, ["Electrical"]);
  assert.deepEqual(copy?.companies, ["Northline"]);
  assert.deepEqual(copy?.locations, []);
  assert.deepEqual(copy?.questions, []);

  assert.equal(
    (await store.addPlaceRecord("production", ada, created.id, { name: "Hall B", rank: "Hall", parentId: "" })).ok,
    true,
  );
  const source = (await store.projectFor("production", "source", ada));
  const next = (await store.projectFor("production", created.id, ada));
  assert.equal(source?.locations.length, 1);
  assert.equal(next?.locations.length, 1);
  assert.notEqual(source?.locations[0].id, next?.locations[0].id);

  const answer = {
    question: "First",
    lead: "1 item is open.",
    rest: "",
    scopes: [],
    asOf: "",
    sourceLine: "",
    visual: "none" as const,
    cardTitle: "",
    list: [],
    evidence: [],
    more: 0,
    rank: [],
    line: [],
    callout: "",
    gaps: [],
    followups: [],
  };
  const first = await store.writeTurn("production", ada, { chatId: "", projectId: created.id, question: "First", answer, prior: [] });
  const second = await store.writeTurn("production", ada, {
    chatId: first,
    projectId: created.id,
    question: "Second",
    answer: { ...answer, question: "Second", lead: "2 items are open." },
    prior: [],
  });
  assert.equal(second, first);
  const chat = await store.readChat("production", ada, first);
  assert.deepEqual(chat?.turns.map((turn) => turn.question), ["First", "Second"]);
  assert.equal(await store.readChat("production", { sub: "user:sam", email: "sam@example.com", name: "Sam" }, first), null);
});

