import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-accounts-live-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");
process.env.COOPAI_PGLITE = path.join(dir, "pglite");
process.env.COOPAI_SIGNIN = "on";

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };

test("one bad person record does not block another invited email", async () => {
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      founder: jonathan,
      operators: [jonathan],
      customers: [
        {
          id: "north",
          name: "North Co",
          people: [
            { sub: "user:ada", email: "ada@example.com", name: "Ada" },
            { sub: "user:other", email: "ada@example.com", name: "Other" },
            { sub: "user:sam", email: "sam@example.com", name: "Sam", role: "admin", status: "active" },
          ],
        },
      ],
      projects: [],
    }),
  );
  const access = await import("../lib/signin-access");
  assert.equal(await access.emailMaySignIn("sam@example.com"), true);
  assert.equal(await access.emailMaySignIn("ada@example.com"), false);
  assert.equal(await access.emailMaySignIn("jonathan@example.com"), true);
});

test("the first invite as a standard user is refused", async () => {
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      founder: jonathan,
      operators: [jonathan],
      customers: [{ id: "fresh", name: "Fresh Co", legacyRoles: false, people: [], invites: [], subscription: { startDate: "", endDate: "", seats: 3, status: "active" } }],
      projects: [],
    }),
  );
  const store = await import("../lib/store");
  const refused = await store.doorInvite("production", jonathan, "fresh", { name: "Sam", email: "sam@example.com", role: "standard" }, "https://coopai.example");
  assert.equal(refused.ok, false);
  assert.equal(refused.ok === false ? refused.code : "", "need-first-admin");
});
