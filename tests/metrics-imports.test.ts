import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const metricsDir = path.join(root, "lib/metrics");
const banned = new Set([
  path.join(root, "lib/answer.ts"),
  path.join(root, "lib/answer-model.ts"),
  path.join(root, "lib/progress-answer.ts"),
  path.join(root, "lib/chat-context.ts"),
]);

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const next = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(next) : [next];
  });
}

function resolveImport(fromFile: string, source: string) {
  if (!source.startsWith(".")) return "";
  const base = path.resolve(path.dirname(fromFile), source);
  for (const candidate of [base, `${base}.ts`, path.join(base, "index.ts")]) {
    if (existsSync(candidate) && candidate.endsWith(".ts")) return candidate;
  }
  return "";
}

function importsOf(file: string) {
  const text = readFileSync(file, "utf8");
  return [...text.matchAll(/from\s+["']([^"']+)["']/g)].map((match) => match[1] ?? "");
}

test("metrics code does not import the old chat files", () => {
  const files = walk(metricsDir).filter((file) => file.endsWith(".ts"));
  assert.equal(files.length > 0, true);
  const seen = new Set<string>();
  const queue = [...files];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    assert.equal(banned.has(file), false, `${file} is an old chat file`);
    for (const source of importsOf(file)) {
      const resolved = resolveImport(file, source);
      if (!resolved) continue;
      assert.equal(banned.has(resolved), false, `${file} imports ${source}`);
      queue.push(resolved);
    }
  }
});
