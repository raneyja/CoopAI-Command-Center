import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-signin-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");
process.env.COOPAI_PGLITE = path.join(dir, "pglite");
process.env.COOPAI_APP_ORIGIN = "https://coopai.example";

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };

test("the sign-in switch stays off locally by default, and the data stage is production", async () => {
  delete process.env.COOPAI_SIGNIN;
  delete process.env.CURSOR_APP_ID;
  const config = await import("../lib/signin-config");
  assert.equal(config.coopaiSignInOn(), false);
  assert.equal(config.dataStage(), "production");
});

test("published sign-in is on unless the emergency override is off", async () => {
  const previous = process.env.CURSOR_APP_ID;
  process.env.CURSOR_APP_ID = "app_test_published";
  delete process.env.COOPAI_SIGNIN;
  const config = await import("../lib/signin-config");
  assert.equal(config.coopaiSignInOn(), true);
  process.env.COOPAI_SIGNIN = "off";
  assert.equal(config.coopaiSignInOn(), false);
  if (previous) process.env.CURSOR_APP_ID = previous;
  else delete process.env.CURSOR_APP_ID;
  delete process.env.COOPAI_SIGNIN;
});

test("an invited email may sign in, and a stranger may not", async () => {
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      founder: jonathan,
      operators: [jonathan],
      customers: [
        {
          id: "north",
          name: "North Co",
          people: [],
          invites: [
            {
              id: "inv-1",
              name: "Ada",
              email: "ada@example.com",
              role: "admin",
              token: "tok",
              invitedBy: "Jonathan",
              sentAt: "2026-12-30T00:00:00.000Z",
              expiresAt: "2027-01-06T00:00:00.000Z",
            },
          ],
          subscription: { startDate: "2026-01-01", endDate: "2027-12-31", seats: 2, status: "active" },
        },
      ],
      projects: [],
    }),
  );
  const access = await import("../lib/signin-access");
  assert.equal(await access.emailMaySignIn("ada@example.com"), true);
  assert.equal(await access.emailMaySignIn("jonathan@example.com"), true);
  assert.equal(await access.emailMaySignIn("stranger@example.com"), false);
  const person = await access.personForVerifiedEmail("jonathan@example.com");
  assert.equal(person?.sub, jonathan.sub);
});

test("a one-time link is stored hashed, and a second use is refused", async () => {
  process.env.COOPAI_SIGNIN = "on";
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      founder: jonathan,
      operators: [jonathan],
      customers: [{ id: "coopai-test", name: "CoopAI test customer", people: [jonathan] }],
      projects: [],
    }),
  );
  const mail = await import("../lib/signin-mail");
  const authLib = await import("../lib/auth");
  mail.clearSentSignInMail();
  const auth = await authLib.getAuth();
  assert.ok(auth);
  await auth!.api.signInMagicLink({
    body: { email: jonathan.email, callbackURL: "/" },
    headers: new Headers(),
  });
  const letter = mail.sentSignInMail()[0];
  assert.ok(letter?.confirmUrl.startsWith("https://coopai.example/sign-in/confirm?next="));
  assert.ok(letter?.confirmUrl.includes("#token="));
  const token = new URLSearchParams(new URL(letter!.confirmUrl).hash.slice(1)).get("token") ?? "";
  assert.equal(token.length > 10, true);
  const first = await auth!.api.magicLinkVerify({
    query: { token, callbackURL: "/" },
    headers: new Headers(),
    asResponse: true,
  });
  assert.equal(first.status < 400, true);
  await assert.rejects(() =>
    auth!.api.magicLinkVerify({
      query: { token, callbackURL: "/" },
      headers: new Headers(),
    }),
  );
  delete process.env.COOPAI_SIGNIN;
});

test("a restored person can ask for another sign-in link", async () => {
  process.env.COOPAI_SIGNIN = "on";
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      founder: jonathan,
      operators: [jonathan],
      customers: [{ id: "north", name: "North Co", people: [{ ...jonathan, role: "admin", status: "active" }] }],
      projects: [],
    }),
  );
  const mail = await import("../lib/signin-mail");
  const route = await import("../app/api/email-link/route");
  mail.clearSentSignInMail();
  for (let i = 0; i < 2; i += 1) {
    const response = await route.POST(
      new Request("https://coopai.example/api/email-link", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
        body: `email=${encodeURIComponent(jonathan.email)}`,
      }),
    );
    assert.equal(response.status, 303);
  }
  assert.equal(mail.sentSignInMail().length, 2);
  delete process.env.COOPAI_SIGNIN;
});
