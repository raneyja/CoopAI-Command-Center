import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

test("the customer app has no Operator pages, actions, or links", () => {
  for (const gone of ["app/operator", "app/operator-actions.ts", "lib/operator-page.ts", "components/OperatorShell.tsx"]) {
    assert.equal(existsSync(gone), false, gone);
  }
  for (const file of [...files("app"), ...files("components")].filter((f) => /\.tsx?$/.test(f))) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /["'`]\/operator|operatorHref|operatorRailHref|openOperator|operator-actions|>\s*Operator\s*</, file);
  }
});

test("People and Log stay in the menu and the team site backend stays", () => {
  const shell = readFileSync("components/Shell.tsx", "utf8");
  assert.match(shell, />\s*People\s*</);
  assert.match(shell, />\s*Log\s*</);
  assert.ok(existsSync("app/api/door/route.ts"));
  assert.ok(existsSync("app/api/staff/me/route.ts"));
});

test("every route has a loading state and internal links avoid full reloads", () => {
  const all = [...files("app"), ...files("components")];
  for (const page of all.filter((f) => f.endsWith("page.tsx"))) assert.ok(existsSync(path.join(path.dirname(page), "loading.tsx")), page);
  for (const file of all.filter((f) => f.endsWith(".tsx"))) assert.doesNotMatch(readFileSync(file, "utf8"), /<a\s[^>]*href=\{?["'`]\//, file);
});
