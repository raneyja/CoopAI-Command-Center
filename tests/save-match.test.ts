import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { valueRows } from "../lib/import";
import type { Person } from "../lib/types";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-match-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

test("choosing a company saves that row, and leaving it unmatched stays unmatched", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = await store.createProjectRecord("production", {
    name: "Match job",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal((await store.addProjectName("production", ada, created.id, "companies", "Voltex Electrical")).ok, true);
  assert.equal(
    (
      await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, {
        datasetName: "Punch",
        preset: "procore-punch",
        fileName: "punch.csv",
        sheetName: "CSV",
        exportDate: "2026-12-15",
        dateOrder: "mdy",
        headers: ["#", "Status", "Company"],
        rows: [["1", "Open", "Voltex Electric"]],
        columns: [
          { header: "#", use: "number" },
          { header: "Status", use: "status" },
          { header: "Company", use: "company" },
        ],
        valuesConfirmed: false,
        places: [],
        statuses: [],
        trades: [],
        companies: [],
      })
    ).ok,
    true,
  );
  const before = await store.projectFor("production", created.id, ada);
  assert.equal(before?.draft?.valuesConfirmed, false);
  assert.equal(valueRows(before!.draft!, before!, null, "companies")[0]?.needs, true);

  assert.equal((await store.saveMatchRecord("production", ada, created.id, "companies", "Voltex Electric", "Voltex Electrical")).ok, true);
  const matched = await store.projectFor("production", created.id, ada);
  assert.equal(matched?.draft?.valuesConfirmed, false);
  assert.deepEqual(matched?.draft?.companies, [{ raw: "Voltex Electric", to: "Voltex Electrical" }]);
  assert.equal(valueRows(matched!.draft!, matched!, null, "companies")[0]?.needs, false);

  assert.equal((await store.saveMatchRecord("production", ada, created.id, "companies", "Voltex Electric", "")).ok, true);
  const cleared = await store.projectFor("production", created.id, ada);
  assert.equal(valueRows(cleared!.draft!, cleared!, null, "companies")[0]?.needs, true);

  assert.equal((await store.saveValues("production", ada, created.id, {
    places: [],
    statuses: [{ raw: "Open", to: "open" }],
    trades: [],
    companies: [{ raw: "Voltex Electric", to: "Voltex Electrical" }],
  })).ok, true);
  const reviewed = await store.projectFor("production", created.id, ada);
  assert.equal(reviewed?.draft?.valuesConfirmed, true);
  assert.equal(reviewed?.draft?.companies[0]?.to, "Voltex Electrical");
});
