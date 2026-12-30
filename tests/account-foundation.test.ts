import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-accounts-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };

function stored() {
  return JSON.parse(readFileSync(process.env.COOPAI_STORE!, "utf8")) as {
    founder?: Person;
    operators?: Person[];
    accounts?: { id: string; email: string; name: string }[];
    customers?: { people: Person[] }[];
    projects?: { dashboards: { id: string; owner: string; ownerSub?: string }[] }[];
    dashboards?: { id: string; owner: string; ownerSub?: string }[];
  };
}

test("accounts are filled from stored people, including an email with no id", async () => {
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      founder: jonathan,
      operators: [jonathan, { sub: "", email: "lee@example.com", name: "Lee" }],
      customers: [
        {
          id: "coopai-test",
          name: "CoopAI test customer",
          people: [jonathan, { sub: "", email: "lee@example.com", name: "Lee" }],
        },
      ],
      projects: [
        {
          id: "demo",
          name: "Demo job",
          owner: "Jonathan",
          timeZone: "America/Chicago",
          structureId: "hall",
          ranks: ["Hall"],
          locations: [],
          members: [{ id: "jonathan", sub: jonathan.sub, email: jonathan.email, name: "Jonathan", role: "admin" }],
          trades: [],
          companies: [],
          questions: [],
          datasets: [],
          dashboards: [{ id: "legacy", name: "Legacy", owner: "Jonathan", charts: [] }],
          draft: null,
        },
      ],
      dashboards: [{ id: "portfolio-legacy", name: "Portfolio legacy", owner: "Jonathan", charts: [] }],
    }),
  );
  const accounts = await import("../lib/accounts");
  const raw = JSON.parse(readFileSync(process.env.COOPAI_STORE!, "utf8"));
  assert.equal(accounts.accountPreflight(raw).conflicts.some((item: { kind: string }) => item.kind === "email-without-id"), true);
  const store = await import("../lib/store");
  await store.prepareCustomerAccounts("production");
  const saved = stored();
  const lee = saved.accounts?.find((item) => item.email === "lee@example.com");
  const founder = saved.accounts?.find((item) => item.id === jonathan.sub);
  assert.ok(lee?.id);
  assert.equal(founder?.email, "jonathan@example.com");
  assert.equal(saved.operators?.find((item) => item.email === "lee@example.com")?.sub ?? "", "");
  assert.equal(saved.projects?.[0]?.dashboards[0]?.ownerSub, jonathan.sub);
  assert.equal(saved.dashboards?.[0]?.ownerSub, jonathan.sub);

  await store.prepareCustomerAccounts("production");
  const again = await store.customerAccountPreflight("production");
  const second = stored();
  assert.equal(second.accounts?.length, saved.accounts?.length);
  assert.equal(second.accounts?.find((item) => item.email === "lee@example.com")?.id, lee?.id);
  assert.equal(again.conflicts.some((item) => item.kind === "missing-founder"), false);
});

test("preflight reports blocking conflicts and a missing founder", async () => {
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      founder: { sub: "", email: "", name: "" },
      operators: [],
      customers: [
        {
          id: "coopai-test",
          name: "CoopAI test customer",
          people: [
            { sub: "user:one", email: "", name: "One" },
            { sub: "user:ada", email: "ada@example.com", name: "Ada" },
            { sub: "user:other", email: "ada@example.com", name: "Other" },
          ],
        },
      ],
      projects: [],
    }),
  );
  const store = await import("../lib/store");
  const report = await store.customerAccountPreflight("production");
  assert.equal(report.ok, false);
  assert.equal(report.conflicts.some((item) => item.kind === "missing-founder"), true);
  assert.equal(report.conflicts.some((item) => item.kind === "id-without-email"), true);
  assert.equal(report.conflicts.some((item) => item.kind === "two-ids-for-email"), true);
});

test("the published app does not claim a missing founder", async () => {
  const previous = process.env.CURSOR_APP_ID;
  process.env.CURSOR_APP_ID = "app_test_published";
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      projects: [],
      customers: [],
      founder: { sub: "", email: "", name: "" },
    }),
  );
  const store = await import("../lib/store");
  await store.ensureFounder("production", { sub: "user:stranger", email: "stranger@example.com", name: "Stranger" });
  const saved = stored();
  assert.equal(saved.founder?.sub ?? "", "");
  if (previous) process.env.CURSOR_APP_ID = previous;
  else delete process.env.CURSOR_APP_ID;
});

test("local development can still claim a missing founder", async () => {
  delete process.env.CURSOR_APP_ID;
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      projects: [],
      customers: [{ id: "coopai-test", name: "CoopAI test customer", people: [jonathan] }],
      founder: { sub: "", email: "", name: "" },
    }),
  );
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  assert.equal(stored().founder?.sub, jonathan.sub);
});
