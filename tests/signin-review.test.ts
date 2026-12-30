import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-signin-review-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");
process.env.COOPAI_PGLITE = path.join(dir, "pglite");
process.env.COOPAI_APP_ORIGIN = "https://coopai.example";

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };
const ada: Person = { sub: "", email: "ada@example.com", name: "Ada" };

function seedInvite() {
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
              email: ada.email,
              role: "admin",
              token: "invite-token",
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
}

test("with the switch off, a signed-out invite keeps the closed page and the host data stage", async () => {
  delete process.env.COOPAI_SIGNIN;
  const invite = await import("../lib/invite-view");
  const stage = await import("../lib/signin-config");
  assert.deepEqual(invite.signedOutInvite(), { title: "Confirm your invite", line: "Sign in to confirm." });
  assert.equal(stage.viewerStage("preview"), "preview");
  assert.equal(stage.viewerStage("production"), "production");
});

test("an invited new person signs in by email link and confirms", async () => {
  process.env.COOPAI_SIGNIN = "on";
  seedInvite();
  const access = await import("../lib/signin-access");
  const mail = await import("../lib/signin-mail");
  const authLib = await import("../lib/auth");
  const store = await import("../lib/store");
  mail.clearSentSignInMail();
  assert.equal(await access.emailMaySignIn(ada.email), true);
  const person = await access.personForVerifiedEmail(ada.email);
  assert.equal(Boolean(person?.sub), true);
  const auth = await authLib.getAuth();
  assert.ok(auth);
  await auth!.api.signInMagicLink({
    body: { email: ada.email, callbackURL: "/invite/invite-token" },
    headers: new Headers(),
  });
  const letter = mail.sentSignInMail()[0];
  const token = new URLSearchParams(new URL(letter!.confirmUrl).hash.slice(1)).get("token") ?? "";
  const verified = await auth!.api.magicLinkVerify({
    query: { token, callbackURL: "/invite/invite-token" },
    headers: new Headers(),
    asResponse: true,
  });
  assert.equal(verified.status < 400, true);
  const signedIn = await access.personForVerifiedEmail(ada.email);
  assert.ok(signedIn?.sub);
  assert.equal((await store.confirmInviteRecord("production", signedIn!, "invite-token")).ok, true);
  delete process.env.COOPAI_SIGNIN;
});

test("a GET of the verify URL does not spend the link", async () => {
  process.env.COOPAI_SIGNIN = "on";
  seedInvite();
  const mail = await import("../lib/signin-mail");
  const authLib = await import("../lib/auth");
  const route = await import("../app/api/auth/[...all]/route");
  mail.clearSentSignInMail();
  const auth = await authLib.getAuth();
  assert.ok(auth);
  await auth!.api.signInMagicLink({
    body: { email: ada.email, callbackURL: "/" },
    headers: new Headers(),
  });
  const token = new URLSearchParams(new URL(mail.sentSignInMail()[0]!.confirmUrl).hash.slice(1)).get("token") ?? "";
  const scanned = await route.GET(new Request(`https://coopai.example/api/auth/magic-link/verify?token=${encodeURIComponent(token)}`));
  assert.equal(scanned.status >= 400, true);
  assert.equal(scanned.headers.get("set-cookie"), null);
  const continued = await auth!.api.magicLinkVerify({
    query: { token, callbackURL: "/" },
    headers: new Headers(),
    asResponse: true,
  });
  assert.equal(continued.status < 400, true);
  delete process.env.COOPAI_SIGNIN;
});

test("the direct magic-link path stays closed, and the emailed link still sends", async () => {
  process.env.COOPAI_SIGNIN = "on";
  seedInvite();
  const mail = await import("../lib/signin-mail");
  const route = await import("../app/api/auth/[...all]/route");
  const emailLink = await import("../app/api/email-link/route");
  mail.clearSentSignInMail();
  const paths = [
    "/api/auth/sign-in/magic-link",
    "/api/auth/sign-in/magic-link/",
    "/api/auth/sign-in/magic-link%2F",
    "/api/auth/sign-in/magic%2Dlink",
    "/api/auth/sign-in%2Fmagic-link",
    "/api/auth/sign-in/magic-link%252F",
  ];
  for (const path of paths) {
    const blocked = await route.POST(
      new Request(`https://coopai.example${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: ada.email, callbackURL: "/" }),
      }),
    );
    assert.equal(blocked.status, 404, path);
    assert.equal((await blocked.json()).error, "closed");
  }
  assert.equal(mail.sentSignInMail().length, 0);
  const google = await route.GET(new Request("https://coopai.example/api/auth/callback/google?code=x&state=y"));
  const googleBody = await google.text();
  assert.notEqual(googleBody, JSON.stringify({ error: "closed" }));
  const sent = await emailLink.POST(
    new Request("https://coopai.example/api/email-link", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `email=${encodeURIComponent(ada.email)}&next=/`,
    }),
  );
  assert.equal(sent.status, 303);
  assert.equal(mail.sentSignInMail().length, 1);
  delete process.env.COOPAI_SIGNIN;
});

test("two mail requests at once cannot both pass a limit of one", async () => {
  const limit = await import("../lib/rate-limit");
  const key = `mail-race-${Date.now()}`;
  const results = await Promise.all([limit.takeRateLimit(key, 1, 60_000), limit.takeRateLimit(key, 1, 60_000)]);
  assert.equal(results.filter(Boolean).length, 1);
});

test("a write with no fetch site needs the fixed origin", async () => {
  const site = await import("../lib/fetch-site");
  const missing = new Request("https://coopai.example/api/sign-out", { method: "POST" });
  const foreign = new Request("https://coopai.example/api/sign-out", {
    method: "POST",
    headers: { origin: "https://evil.example" },
  });
  const fixed = new Request("https://coopai.example/api/sign-out", {
    method: "POST",
    headers: { origin: "https://coopai.example" },
  });
  assert.equal(site.writeAllowed(missing), false);
  assert.equal(site.writeAllowed(foreign), false);
  assert.equal(site.writeAllowed(fixed), true);
});
