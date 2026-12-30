import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("with sign-in on, Operator stays closed on the customer app", async () => {
  process.env.COOPAI_SIGNIN = "on";
  const page = await import("../lib/operator-page");
  assert.equal(page.customerOperatorOpen(), false);
  assert.match(readFileSync("app/operator-actions.ts", "utf8"), /customerOperatorOpen/);
  assert.match(readFileSync("lib/operator-page.ts", "utf8"), /customerOperatorOpen/);
  process.env.COOPAI_SIGNIN = "";
  assert.equal(page.customerOperatorOpen(), true);
});
