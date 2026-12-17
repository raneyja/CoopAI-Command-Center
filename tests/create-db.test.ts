import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("a failed database write stays a sentence", () => {
  const env = { ...process.env };
  delete env.COOPAI_STORE;
  env.DATABASE_URL = "postgres://127.0.0.1:1/none";
  const result = spawnSync(
    "npx",
    [
      "tsx",
      "--input-type=module",
      "-e",
      `
        const store = await import("./lib/store.ts");
        const notices = await import("./lib/notices.ts");
        const created = await store.createProjectRecord("production", {
          name: "Blocked",
          structureId: "hall-level",
          copyFromId: "",
          person: { sub: "user:ada", email: "ada@example.com", name: "Ada" },
        });
        if (created.ok) throw new Error("created");
        if (created.code !== "not-created") throw new Error(created.code);
        if (notices.noticeText({ n: "not-created" }) !== "The project was not created.") throw new Error("sentence");
        process.exit(0);
      `,
    ],
    { env, encoding: "utf8", timeout: 20000 },
  );
  assert.equal(result.status, 0, result.stderr);
});
