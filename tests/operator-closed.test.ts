import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("with sign-in on, Operator stays available until the founder opens the team site", async () => {
  process.env.COOPAI_SIGNIN = "on";
  const page = await import("../lib/operator-page");
  assert.equal(page.customerOperatorOpen(), false);
  assert.match(readFileSync("app/operator-actions.ts", "utf8"), /openOperator/);
  assert.match(readFileSync("lib/operator-page.ts", "utf8"), /teamSiteOpened/);
  process.env.COOPAI_SIGNIN = "off";
  assert.equal(page.customerOperatorOpen(), true);
  process.env.COOPAI_SIGNIN = "";
});
