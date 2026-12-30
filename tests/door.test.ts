import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-door-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");
process.env.COOPAI_PGLITE = path.join(dir, "pglite");
process.env.COOPAI_APP_ORIGIN = "https://coopai.example";
process.env.COOPAI_SIGNIN = "on";

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };
const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

writeFileSync(
  process.env.COOPAI_STORE,
  JSON.stringify({
    founder: jonathan,
    operators: [jonathan],
    customers: [
      {
        id: "north",
        name: "North Co",
        legacyRoles: false,
        people: [{ sub: ada.sub, email: ada.email, name: ada.name, role: "admin", projectIds: ["hall"], status: "active" }],
        invites: [
          {
            id: "inv-lee",
            name: "Lee",
            email: "lee@example.com",
            role: "standard",
            token: "invite-token-secret",
            invitedBy: "Ada",
            sentAt: "2026-12-30T00:00:00.000Z",
            expiresAt: "2027-01-06T00:00:00.000Z",
          },
        ],
        subscription: { startDate: "2026-01-01", endDate: "2026-12-31", seats: 4, status: "active" },
      },
    ],
    projects: [
      {
        id: "hall",
        name: "Hall job",
        customerId: "north",
        datasets: [{ id: "ds-1", name: "Punch list", versions: [] }],
        chats: [{ id: "chat-1", title: "Private chat" }],
        dashboards: [{ id: "dash-1", name: "Private board" }],
      },
    ],
    audit: [
      {
        id: "log-1",
        customerId: "north",
        at: "2026-12-30T12:00:00.000Z",
        who: "Ada",
        what: "Imported punch-secret.csv",
        action: "file-import",
        targetEmail: "",
      },
      {
        id: "log-2",
        customerId: "north",
        at: "2026-12-30T12:05:00.000Z",
        who: "Ada",
        what: "Changed the mapping on Punch list",
        action: "mapping-change",
        targetEmail: "",
      },
    ],
  }),
);

async function staffSession(email = jonathan.email) {
  const staff = await import("../lib/staff");
  return staff.openStaffSessionFor(email);
}

async function call(headers: Record<string, string>, body: unknown) {
  const route = await import("../app/api/door/route");
  return route.POST(
    new Request("https://coopai.example/api/door", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

test("the door refuses a missing or unknown staff session", async () => {
  assert.equal((await call({}, { ask: "customers" })).status, 401);
  assert.equal((await call({ "x-coopai-staff-session": "nope" }, { ask: "customers" })).status, 401);
});

test("a customer session does not open the door", async () => {
  const mail = await import("../lib/signin-mail");
  const authLib = await import("../lib/auth");
  mail.clearSentSignInMail();
  const auth = await authLib.getAuth();
  assert.ok(auth);
  await auth!.api.signInMagicLink({
    body: { email: ada.email, callbackURL: "/" },
    headers: new Headers(),
  });
  const letter = mail.sentSignInMail()[0];
  const token = new URLSearchParams(new URL(letter!.confirmUrl).hash.slice(1)).get("token") ?? "";
  const verified = await auth!.api.magicLinkVerify({
    query: { token, callbackURL: "/" },
    headers: new Headers(),
    asResponse: true,
  });
  const cookie = (verified.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
  assert.equal(cookie.includes("session_token"), true);
  const alone = await call({ cookie }, { ask: "customers" });
  assert.equal(alone.status, 401);
  const asCustomer = await staffSession(ada.email);
  assert.equal(asCustomer, "");
  const refused = await call({ cookie, "x-coopai-staff-session": "asserted" }, { ask: "customers" });
  assert.equal(refused.status, 401);
});

test("the door returns account data and hides files, chats, dashboards, and invite tokens", async () => {
  const session = await staffSession();
  const headers = { "x-coopai-staff-session": session };
  const staffAsk = await call(headers, { ask: "staff" });
  assert.equal(staffAsk.status, 200);
  assert.equal((await staffAsk.json()).staff.email, jonathan.email);

  const listed = await call(headers, { ask: "customers" });
  assert.equal(listed.status, 200);
  const listBody = await listed.json();
  assert.equal(listBody.customers[0].name, "North Co");
  assert.equal(listBody.customers[0].subscription.seats, 4);
  assert.equal(listBody.customers[0].subscription.seatsUsed, 2);

  const opened = await call(headers, { ask: "customer", id: "north" });
  assert.equal(opened.status, 200);
  const body = await opened.json();
  const text = JSON.stringify(body);
  assert.equal(body.customer.people[0].email, "ada@example.com");
  assert.equal(body.customer.people[0].status, "active");
  assert.deepEqual(body.customer.people[0].projects, ["Hall job"]);
  assert.equal(body.customer.invites[0].email, "lee@example.com");
  assert.equal(body.customer.invites[0].status, "invited");
  assert.equal(body.customer.projects[0].name, "Hall job");
  assert.equal(body.customer.log.some((line: { what: string }) => line.what === "Imported a file"), true);
  assert.equal(body.customer.log.some((line: { what: string }) => line.what === "Changed a mapping"), true);
  for (const hidden of ["invite-token-secret", "punch-secret.csv", "Punch list", "Private chat", "Private board", "datasets", "dashboards", "chats", "token"]) {
    assert.equal(text.includes(hidden), false, hidden);
  }

  const search = await call(headers, { ask: "search", query: "lee@" });
  const hits = await search.json();
  assert.equal(hits.hits[0].email, "lee@example.com");
  assert.equal(hits.hits[0].customerName, "North Co");
});

test("the door stays closed when sign-in is off, and a door write skips the browser check", async () => {
  const { middleware } = await import("../middleware");
  process.env.COOPAI_SIGNIN = "on";
  const door = middleware(
    new NextRequest("https://coopai.example/api/door", {
      method: "POST",
      headers: { "sec-fetch-site": "cross-site" },
    }),
  );
  assert.equal(door.status, 200);
  const other = middleware(
    new NextRequest("https://coopai.example/people", {
      method: "POST",
      headers: { "sec-fetch-site": "cross-site" },
    }),
  );
  assert.equal(other.status, 403);

  process.env.COOPAI_SIGNIN = "off";
  const session = await staffSession();
  assert.equal((await call({ "x-coopai-staff-session": session }, { ask: "customers" })).status, 404);
  process.env.COOPAI_SIGNIN = "on";
});
