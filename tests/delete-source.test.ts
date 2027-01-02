import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { ImportDraft, Person } from "../lib/types";
import { addStandard, onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-delete-source-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const sam: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };

function rfi(name: string, date: string): ImportDraft {
  return {
    datasetName: name,
    preset: "procore-rfi",
    fileName: `${name}.csv`,
    sheetName: "CSV",
    exportDate: date,
    dateOrder: "mdy",
    headers: ["Number", "Status"],
    rows: [["1", "Open"]],
    columns: [
      { header: "Number", use: "number" },
      { header: "Status", use: "status" },
    ],
    valuesConfirmed: true,
    places: [],
    statuses: [{ raw: "Open", to: "open" }],
    trades: [],
    companies: [],
  };
}

test("deleting a source removes its imports and leaves the other source", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Delete job",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  await addStandard(ada, sam, created.id);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, rfi("Procore RFIs", "2026-12-15"))).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, rfi("Procore RFIs west", "2026-12-16"))).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const before = await store.projectFor("production", created.id, ada);
  const first = before?.datasets.find((dataset) => dataset.name === "Procore RFIs");
  assert.ok(first);
  assert.equal((await store.removeDataset("production", sam, created.id, first.id)).ok, false);
  assert.equal((await store.projectFor("production", created.id, ada))?.datasets.length, 2);
  assert.equal((await store.removeDataset("production", ada, created.id, first.id)).ok, true);
  const after = await store.projectFor("production", created.id, ada);
  assert.deepEqual(after?.datasets.map((dataset) => dataset.name), ["Procore RFIs west"]);
  assert.equal(after?.datasets[0]?.versions.length, 1);
  assert.equal(after?.datasets[0]?.places.length, 0);
});
