import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-door-actions-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");
process.env.COOPAI_SIGNIN = "on";
process.env.COOPAI_VENDOR_KEY = "door-secret";

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };
const helper: Person = { sub: "", email: "helper@example.com", name: "Helper" };
const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const sam: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };

writeFileSync(
  process.env.COOPAI_STORE,
  JSON.stringify({
    founder: jonathan,
    operators: [jonathan, helper],
    customers: [
      {
        id: "north",
        name: "North Co",
        legacyRoles: false,
        people: [
          { sub: ada.sub, email: ada.email, name: ada.name, role: "admin", status: "active", projectIds: [] },
          { sub: sam.sub, email: sam.email, name: sam.name, role: "standard", status: "active", projectIds: [] },
        ],
        invites: [],
        subscription: { startDate: "2026-01-01", endDate: "2026-12-31", seats: 4, status: "active" },
      },
    ],
    projects: [],
    audit: [],
  }),
);

async function staffHeader(email: string, name: string) {
  const door = await import("../lib/door");
  return door.signStaffAssertion("door-secret", { email, sub: "", name, exp: Math.floor(Date.now() / 1000) + 120 });
}

async function call(email: string, name: string, body: unknown) {
  const route = await import("../app/api/door/route");
  return route.POST(
    new Request("https://coopai.example/api/door", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-coopai-key": "door-secret",
        "x-coopai-staff": await staffHeader(email, name),
      },
      body: JSON.stringify(body),
    }),
  );
}

test("the team can suspend a person, and the customer admin cannot undo it", async () => {
  const suspended = await call(jonathan.email, jonathan.name, { ask: "suspend", id: "north", email: sam.email });
  assert.equal(suspended.status, 200);
  const store = await import("../lib/store");
  assert.equal(await store.customerSeat("production", sam), null);
  const log = await store.doorCustomer("production", "north");
  assert.equal(log?.log.some((line) => line.what === `CoopAI suspended ${sam.email}`), true);
  assert.equal((await store.restoreCustomerPersonRecord("production", ada, sam.email)).ok, false);
  assert.equal((await store.inviteCustomerPersonRecord("production", ada, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, false);
  const restored = await call(jonathan.email, jonathan.name, { ask: "restore", id: "north", email: sam.email });
  assert.equal(restored.status, 200);
  assert.equal((await store.customerSeat("production", sam))?.role, "standard");
});

test("only the founder can add a teammate", async () => {
  const refused = await call(helper.email, helper.name, { ask: "add-teammate", name: "Pat", email: "pat@example.com" });
  assert.equal(refused.status, 409);
  const added = await call(jonathan.email, jonathan.name, { ask: "add-teammate", name: "Pat", email: "pat@example.com" });
  assert.equal(added.status, 200);
  const team = await call(helper.email, helper.name, { ask: "team" });
  const body = await team.json();
  assert.equal(body.founder, false);
  assert.equal(body.operators.some((item: { email: string }) => item.email === "pat@example.com"), true);
});
