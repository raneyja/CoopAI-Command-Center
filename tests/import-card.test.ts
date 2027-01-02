import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { importResumePath } from "../lib/import";
import type { Person } from "../lib/types";
import { addStandard, onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-card-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const sam: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };

test("continue opens the step the import left, and delete clears only the unfinished import", async () => {
  assert.equal(importResumePath("job", "values"), "/projects/job/sources/import/values");
  assert.equal(importResumePath("job"), "/projects/job/sources/import");

  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Card job",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  await addStandard(ada, sam, created.id);

  const file = {
    datasetName: "Procore RFIs",
    preset: "procore-rfi" as const,
    fileName: "rfis.csv",
    sheetName: "CSV",
    exportDate: "2026-12-15",
    dateOrder: "mdy" as const,
    headers: ["Number", "Status"],
    rows: [["1", "Open"]],
    columns: [
      { header: "Number", use: "number" as const },
      { header: "Status", use: "status" as const },
    ],
    valuesConfirmed: true,
    places: [],
    statuses: [{ raw: "Open", to: "open" }],
    trades: [],
    companies: [],
  };
  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, file)).ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);

  assert.equal((await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, { ...file, exportDate: "2026-12-16" })).ok, true);
  assert.equal((await store.rememberImportStep("production", ada, created.id, "values")).ok, true);
  const started = await store.projectFor("production", created.id, ada);
  assert.equal(started?.draft?.leftAt, "values");
  assert.equal(started?.draft?.datasetName, "Procore RFIs");

  assert.equal((await store.cancelImport("production", sam, created.id)).ok, false);
  assert.equal((await store.projectFor("production", created.id, ada))?.draft?.datasetName, "Procore RFIs");

  assert.equal((await store.cancelImport("production", ada, created.id)).ok, true);
  const cleared = await store.projectFor("production", created.id, ada);
  assert.equal(cleared?.draft, null);
  assert.equal(cleared?.datasets[0]?.name, "Procore RFIs");
  assert.equal(cleared?.datasets[0]?.versions[0]?.current, true);
});
