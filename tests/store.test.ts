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
          trades: ["Electrical"],
          companies: ["Northline"],
          questions: ["What is open?"],
        },
      ],
    }),
  );

  const created = store.createProjectRecord("production", {
    name: "New job",
    structureId: "hall-level",
    copyFromId: "source",
    owner: "Ada",
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const copy = store.getProject("production", created.id);
  assert.deepEqual(copy?.trades, ["Electrical"]);
  assert.deepEqual(copy?.companies, ["Northline"]);
  assert.deepEqual(copy?.locations, []);
  assert.deepEqual(copy?.questions, []);

  assert.equal(
    store.addPlaceRecord("production", created.id, { name: "Hall B", rank: "Hall", parentId: "" }).ok,
    true,
  );
  const source = store.getProject("production", "source");
  const next = store.getProject("production", created.id);
  assert.equal(source?.locations.length, 1);
  assert.equal(next?.locations.length, 1);
  assert.notEqual(source?.locations[0].id, next?.locations[0].id);
});

