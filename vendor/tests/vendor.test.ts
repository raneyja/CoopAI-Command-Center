import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-vendor-"));
process.env.VENDOR_STORE = path.join(dir, "vendor.json");
process.env.COOPAI_VENDOR_KEY = "door-secret";
process.env.COOPAI_VENDOR_ORIGIN = "http://127.0.0.1:43111";

const door = createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on("data", (chunk) => chunks.push(chunk as Buffer));
  request.on("end", () => {
    const key = request.headers["x-coopai-key"];
    const staff = String(request.headers["x-coopai-staff"] ?? "");
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as { ask?: string };
    if (key !== "door-secret" || !staff.includes(".")) {
      response.writeHead(401, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "refused" }));
      return;
    }
    const email = JSON.parse(Buffer.from(staff.split(".")[0], "base64url").toString("utf8")).email as string;
    if (email !== "jonathan@example.com") {
      response.writeHead(403, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "refused" }));
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    if (body.ask === "staff") response.end(JSON.stringify({ staff: { email, name: "Jonathan" } }));
    else response.end(JSON.stringify({ ok: true }));
  });
});

test.before(async () => {
  await new Promise<void>((resolve) => door.listen(0, "127.0.0.1", () => resolve()));
  const address = door.address();
  if (!address || typeof address === "string") throw new Error("door");
  process.env.COOPAI_CUSTOMER_ORIGIN = `http://127.0.0.1:${address.port}`;
});

test("a team email can be offered a sign-in link, and a customer email cannot", async () => {
  const mail = await import("../lib/mail");
  const route = await import("../app/api/email-link/route");
  mail.clearStaffMail();
  const customer = await route.POST(
    new Request("http://127.0.0.1/api/email-link", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "email=ada@example.com",
    }),
  );
  assert.equal(customer.status, 303);
  assert.equal(mail.sentStaffMail().length, 0);

  const staff = await route.POST(
    new Request("http://127.0.0.1/api/email-link", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "email=jonathan@example.com",
    }),
  );
  assert.equal(staff.status, 303);
  assert.equal(mail.sentStaffMail()[0]?.to, "jonathan@example.com");
  const token = new URL(mail.sentStaffMail()[0].url).searchParams.get("token") ?? "";
  const session = await import("../lib/session");
  assert.equal(session.peekSignInLink(token), "jonathan@example.com");
  assert.equal(session.peekSignInLink(token), "jonathan@example.com");
  assert.equal(session.takeSignInLink(token), "jonathan@example.com");
  assert.equal(session.takeSignInLink(token), "");
});

test.after(() => {
  door.close();
});
