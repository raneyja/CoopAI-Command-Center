import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

function runLocal(script: string) {
  const dir = mkdtempSync(path.join(tmpdir(), "coopai-persist-"));
  const env = { ...process.env };
  delete env.COOPAI_STORE;
  delete env.COOPAI_SIGNIN;
  delete env.DATABASE_URL;
  delete env.CURSOR_APP_ID;
  env.COOPAI_PGLITE = path.join(dir, "pglite");
  const wrapped = `await (async () => {\n${script}\n})();`;
  return spawnSync("npx", ["tsx", "--input-type=module", "-e", wrapped], {
    env,
    encoding: "utf8",
    timeout: 12000,
    cwd: process.cwd(),
  });
}

test("the default local database loads with the switch off", () => {
  const result = runLocal(`
    const store = await import("./lib/store.ts");
    const person = { sub: "user:dev", email: "dev@example.com", name: "Dev Viewer" };
    await store.ensureFounder("production", person);
    const access = await store.operatorAccess("production", person);
    if (!access.founder) throw new Error("founder");
  `);
  assert.equal(result.status, 0, result.stderr || result.stdout || "local database did not load");
});

test("an email-only person who later signs in keeps one account row", () => {
  const result = runLocal(`
    const store = await import("./lib/store.ts");
    const db = await import("./lib/db.ts");
    const founder = { sub: "user:dev", email: "dev@example.com", name: "Dev Viewer" };
    await store.ensureFounder("production", founder);
    const rows = await db.sql("select document from app_store where stage = $1", ["production"]);
    const document = rows[0].document;
    document.operators = [...(document.operators ?? []), { sub: "", email: "lee@example.com", name: "Lee" }];
    await db.sql("update app_store set document = $1::jsonb where stage = $2", [JSON.stringify(document), "production"]);
    await store.prepareCustomerAccounts("production");
    const first = await db.sql("select id, email from coopai_accounts where email = $1", ["lee@example.com"]);
    if (first.length !== 1) throw new Error("first account");
    const again = await db.sql("select document from app_store where stage = $1", ["production"]);
    const next = again[0].document;
    next.operators = next.operators.map((item) => item.email === "lee@example.com" ? { ...item, sub: "user:lee" } : item);
    await db.sql("update app_store set document = $1::jsonb where stage = $2", [JSON.stringify(next), "production"]);
    await store.prepareCustomerAccounts("production");
    const saved = await db.sql("select id, email from coopai_accounts where email = $1", ["lee@example.com"]);
    if (saved.length !== 1 || saved[0].id !== "user:lee") throw new Error(JSON.stringify(saved));
  `);
  assert.equal(result.status, 0, result.stderr || result.stdout || "account rewrite failed");
});

test("account rows roll back with the store transaction", () => {
  const result = runLocal(`
    const db = await import("./lib/db.ts");
    const accounts = await import("./lib/accounts.ts");
    try {
      await db.transaction(async (query) => {
        await accounts.persistAccounts([{ id: "user:rollback", email: "rollback@example.com", name: "Rollback" }], query);
        throw new Error("rollback");
      });
    } catch (error) {
      if (!(error instanceof Error) || error.message !== "rollback") throw error;
    }
    const rows = await db.sql("select id from coopai_accounts where email = $1", ["rollback@example.com"]);
    if (rows.length !== 0) throw new Error("account row committed outside the transaction");
  `);
  assert.equal(result.status, 0, result.stderr || result.stdout || "account write did not roll back");
});
