import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-exposure-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");
process.env.COOPAI_PGLITE = path.join(dir, "pglite");

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };
const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const sam: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };

test("Sources and Settings pages check the seat themselves", () => {
  const pages = [
    "app/projects/[id]/sources/page.tsx",
    "app/projects/[id]/sources/import/page.tsx",
    "app/projects/[id]/sources/import/columns/page.tsx",
    "app/projects/[id]/sources/import/values/page.tsx",
    "app/projects/[id]/sources/import/review/page.tsx",
    "app/projects/[id]/sources/[datasetId]/history/page.tsx",
    "app/projects/[id]/sources/[datasetId]/quality/page.tsx",
    "app/projects/[id]/settings/page.tsx",
    "app/projects/[id]/settings/companies/page.tsx",
    "app/projects/[id]/settings/locations/page.tsx",
    "app/projects/[id]/settings/members/page.tsx",
    "app/projects/[id]/settings/trades/page.tsx",
  ];
  for (const file of pages) {
    const text = readFileSync(file, "utf8");
    assert.match(text, /openManagedProject/);
  }
});

test("an upload checks import rights before it reads the file", () => {
  const text = readFileSync("app/import-actions.ts", "utf8");
  const upload = text.slice(text.indexOf("export async function uploadFile"));
  const gate = upload.indexOf("mayImport");
  const read = upload.indexOf("arrayBuffer");
  assert.ok(gate >= 0 && read > gate);
});

test("a refused Sources visit writes one access-denied line for the day", async () => {
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      founder: jonathan,
      operators: [jonathan],
      customers: [],
      projects: [],
    }),
  );
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  const created = await store.createCustomerAccount("production", jonathan, "Exposure Co");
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
  const token = await store.inviteTokenFor("production", created.id, ada.email);
  assert.equal((await store.confirmInviteRecord("production", ada, token)).ok, true);
  assert.equal(
    (await store.inviteCustomerPersonRecord("production", ada, { name: "Sam", email: sam.email, role: "standard" }, "https://coopai.example")).ok,
    true,
  );
  const samToken = await store.inviteTokenFor("production", created.id, sam.email);
  assert.equal((await store.confirmInviteRecord("production", sam, samToken)).ok, true);

  await store.noteAccessDenied("production", sam, created.id);
  await store.noteAccessDenied("production", sam, created.id);
  const log = await store.operatorCustomerLog("production", jonathan, created.id);
  const denied = (log?.lines ?? []).filter((line) => line.what === "Access denied");
  assert.equal(denied.length, 1);
  assert.equal(denied[0]?.targetEmail, sam.email);
});

test("model calls stay unlimited until sign-in is on, then they are capped", async () => {
  delete process.env.COOPAI_SIGNIN;
  const limit = await import("../lib/model-limit");
  assert.equal(await limit.allowModelCall("user:ada"), true);
  process.env.COOPAI_SIGNIN = "on";
  for (let i = 0; i < 30; i += 1) assert.equal(await limit.allowModelCall("user:rate"), true);
  assert.equal(await limit.allowModelCall("user:rate"), false);
  delete process.env.COOPAI_SIGNIN;
});
