import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

const links: string[] = [];

const door = createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on("data", (chunk) => chunks.push(chunk as Buffer));
  request.on("end", () => {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as { email?: string; ask?: string; session?: string };
    const session = String(request.headers["x-coopai-staff-session"] ?? body.session ?? "");
    response.writeHead(200, { "content-type": "application/json" });
    if (request.url === "/api/staff/link") {
      if (body.email === "jonathan@example.com") links.push("staff-token");
      response.end(JSON.stringify({ ok: true }));
      return;
    }
    if (request.url === "/api/staff/config") {
      response.end(JSON.stringify({ google: false, googleClientId: "" }));
      return;
    }
    if (request.url === "/api/door") {
      if (session !== "staff-session") {
        response.writeHead(401, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "refused" }));
        return;
      }
      response.end(JSON.stringify({ staff: { email: "jonathan@example.com", name: "Jonathan" } }));
      return;
    }
    response.end(JSON.stringify({ ok: true }));
  });
});

test.before(async () => {
  await new Promise<void>((resolve) => door.listen(0, "127.0.0.1", () => resolve()));
  const address = door.address();
  if (!address || typeof address === "string") throw new Error("door");
  process.env.COOPAI_CUSTOMER_ORIGIN = `http://127.0.0.1:${address.port}`;
});

test("a team email can be offered a sign-in link, and a customer email gets the same reply", async () => {
  const route = await import("../app/api/email-link/route");
  const customer = await route.POST(
    new Request("http://127.0.0.1/api/email-link", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: "email=ada@example.com",
    }),
  );
  assert.equal(customer.status, 303);
  assert.equal(links.length, 0);

  const staff = await route.POST(
    new Request("http://127.0.0.1/api/email-link", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: "email=jonathan@example.com",
    }),
  );
  assert.equal(staff.status, 303);
  assert.equal(links.length, 1);
});

test.after(() => {
  door.close();
});
