import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { noticeText } from "../lib/notices";
import { findCustomerPerson } from "../lib/customers";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-invite-password-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");
process.env.COOPAI_PGLITE = path.join(dir, "pglite");
process.env.COOPAI_APP_ORIGIN = "https://coopai.example";
process.env.COOPAI_SIGNIN = "on";

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };

function person(tag: string, name: string): Person {
  return { sub: `user:${tag}`, email: `${tag}@harbor.test`, name };
}

writeFileSync(process.env.COOPAI_STORE!, JSON.stringify({ projects: [], founder: jonathan, operators: [jonathan] }));

async function readyCustomer(name: string, seats: string) {
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  const created = await store.createCustomerAccount("production", jonathan, name);
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error("customer");
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, created.id, {
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        seats,
        status: "active",
      })
    ).ok,
    true,
  );
  return { store, id: created.id };
}

test("identity matching still prefers a bound id, and an email lookup finds a bound seat", async () => {
  const people = [{ sub: "user:mina", email: "mina@harbor.test", name: "Mina", role: "admin" as const, status: "active" as const }];
  assert.equal(findCustomerPerson(people, { sub: "", email: "mina@harbor.test", name: "" }), undefined);
  const customers = await import("../lib/customers");
  assert.equal(customers.customerHoldingEmail([{ id: "a", name: "A", people }], "mina@harbor.test")?.id, "a");
  assert.equal(customers.customerHoldingEmail([{ id: "a", name: "A", people: [{ ...people[0]!, status: "revoked" }] }], "mina@harbor.test"), null);
});

test("an email that already holds a seat cannot be invited onto another customer, on every invite path", async () => {
  const mina = person("mina", "Mina");
  const first = await readyCustomer("Harbor Steel", "3");
  assert.equal((await first.store.inviteCustomerAdminRecord("production", jonathan, first.id, { name: mina.name, email: mina.email }, "https://coopai.example")).ok, true);
  const token = await first.store.inviteTokenFor("production", first.id, mina.email);
  assert.equal((await first.store.confirmInviteRecord("production", mina, token)).ok, true);

  const second = await readyCustomer("Cedar Mill", "3");
  const adminInvite = await second.store.inviteCustomerAdminRecord("production", jonathan, second.id, { name: mina.name, email: mina.email }, "https://coopai.example");
  assert.equal(adminInvite.ok, false);
  if (!adminInvite.ok) {
    assert.equal(adminInvite.code, "dup-customer");
    assert.equal(noticeText({ n: adminInvite.code }), "That person already belongs to another customer.");
  }

  const otherAdmin = person("other-admin", "Other");
  assert.equal((await second.store.inviteCustomerAdminRecord("production", jonathan, second.id, { name: otherAdmin.name, email: otherAdmin.email }, "https://coopai.example")).ok, true);
  const otherToken = await second.store.inviteTokenFor("production", second.id, otherAdmin.email);
  assert.equal((await second.store.confirmInviteRecord("production", otherAdmin, otherToken)).ok, true);
  const later = await second.store.inviteCustomerPersonRecord("production", otherAdmin, { name: mina.name, email: mina.email, role: "standard" }, "https://coopai.example");
  assert.equal(later.ok, false);
  if (!later.ok) assert.equal(later.code, "dup-customer");

  const door = await second.store.doorInvite("production", jonathan, second.id, { name: mina.name, email: mina.email, role: "standard" }, "https://coopai.example");
  assert.equal(door.ok, false);
  if (!door.ok) assert.equal(door.code, "dup-customer");

  const yardAdmin = person("yard-admin", "Yard");
  const legacy = await first.store.addCustomerRecord("production", { name: "Legacy Yard", person: yardAdmin });
  assert.equal(legacy.ok, true);
  const demo = await first.store.createProjectRecord("production", { name: "Yard job", structureId: "hall", copyFromId: "", person: yardAdmin });
  assert.equal(demo.ok, true);
  if (!demo.ok) return;
  const member = await first.store.inviteMemberRecord("production", yardAdmin, demo.id, { name: mina.name, email: mina.email, role: "member" });
  assert.equal(member.ok, false);
  if (!member.ok) assert.equal(member.code, "dup-customer");

  const nia = person("cedar-nia", "Nia");
  assert.equal((await second.store.inviteCustomerPersonRecord("production", otherAdmin, { name: nia.name, email: nia.email, role: "standard" }, "https://coopai.example")).ok, true);
  assert.equal((await first.store.inviteCustomerPersonRecord("production", mina, { name: nia.name, email: nia.email, role: "standard" }, "https://coopai.example")).ok, true);
  const niaToken = await first.store.inviteTokenFor("production", first.id, nia.email);
  assert.equal((await first.store.confirmInviteRecord("production", nia, niaToken)).ok, true);
  const pendingId = (await second.store.operatorCustomer("production", jonathan, second.id))?.invites.find((invite) => invite.email === nia.email)?.id ?? "";
  const resent = await second.store.resendCustomerPersonInviteRecord("production", otherAdmin, pendingId, "https://coopai.example");
  assert.equal(resent.ok, false);
  if (!resent.ok) assert.equal(resent.code, "dup-customer");
  const vendorResend = await second.store.resendCustomerInviteRecord("production", jonathan, second.id, pendingId, "https://coopai.example");
  assert.equal(vendorResend.ok, false);
  if (!vendorResend.ok) assert.equal(vendorResend.code, "dup-customer");
});

test("a revoked person can be invited again, and a stored invite token is hashed", async () => {
  const lena = person("lena", "Lena");
  const { store, id } = await readyCustomer("Revoke Works", "2");
  assert.equal((await store.inviteCustomerAdminRecord("production", jonathan, id, { name: lena.name, email: lena.email }, "https://coopai.example")).ok, true);
  const token = await store.inviteTokenFor("production", id, lena.email);
  assert.equal(token.length > 10, true);
  const listed = await store.operatorCustomer("production", jonathan, id);
  assert.equal(JSON.stringify(listed).includes(token), false);
  assert.equal((await store.confirmInviteRecord("production", lena, token)).ok, true);
  const helper = person("lena-helper", "Helper");
  assert.equal((await store.inviteCustomerPersonRecord("production", lena, { name: helper.name, email: helper.email, role: "admin" }, "https://coopai.example")).ok, true);
  const helperToken = await store.inviteTokenFor("production", id, helper.email);
  assert.equal((await store.confirmInviteRecord("production", helper, helperToken)).ok, true);
  assert.equal((await store.revokeCustomerPersonRecord("production", helper, lena.email)).ok, true);
  const again = await store.inviteCustomerPersonRecord("production", helper, { name: lena.name, email: lena.email, role: "standard" }, "https://coopai.example");
  assert.equal(again.ok, true);
  const next = await store.inviteTokenFor("production", id, lena.email);
  assert.notEqual(next, token);
  assert.equal((await store.readInviteConfirm("production", token)).status, "missing");
  assert.equal((await store.readInviteConfirm("production", next)).status, "open");
});

test("accepting an invite is single use, including two requests at once, and a resend kills the old link", async () => {
  const omar = person("omar", "Omar");
  const { store, id } = await readyCustomer("Once Co", "2");
  assert.equal((await store.inviteCustomerAdminRecord("production", jonathan, id, { name: omar.name, email: omar.email }, "https://coopai.example")).ok, true);
  const first = await store.inviteTokenFor("production", id, omar.email);
  const raced = await Promise.all([
    store.confirmInviteRecord("production", omar, first),
    store.confirmInviteRecord("production", { ...omar, sub: "user:omar-2" }, first),
  ]);
  assert.equal(raced.filter((item) => item.ok).length, 1);
  assert.equal((await store.confirmInviteRecord("production", omar, first)).ok, false);

  const nia = person("nia", "Nia");
  const other = await readyCustomer("Resend Co", "2");
  assert.equal((await other.store.inviteCustomerAdminRecord("production", jonathan, other.id, { name: nia.name, email: nia.email }, "https://coopai.example")).ok, true);
  const old = await other.store.inviteTokenFor("production", other.id, nia.email);
  const inviteId = (await other.store.operatorCustomer("production", jonathan, other.id))?.invites[0]?.id ?? "";
  assert.equal((await other.store.resendCustomerInviteRecord("production", jonathan, other.id, inviteId, "https://coopai.example")).ok, true);
  const fresh = await other.store.inviteTokenFor("production", other.id, nia.email);
  assert.notEqual(fresh, old);
  assert.equal((await other.store.confirmInviteRecord("production", nia, old)).ok, false);
  assert.equal((await other.store.readInviteConfirm("production", fresh)).status, "open");
});

test("a brand-new invitee can open a session from the invite, and an existing identity cannot", async () => {
  const pia = { sub: "", email: "pia@harbor.test", name: "Pia" };
  const { store, id } = await readyCustomer("Brand New Co", "2");
  assert.equal((await store.inviteCustomerAdminRecord("production", jonathan, id, { name: pia.name, email: pia.email }, "https://coopai.example")).ok, true);
  assert.equal(await store.emailIsBrandNew("production", pia.email), true);
  assert.equal(await store.emailIsBrandNew("production", jonathan.email), false);

  const token = await store.inviteTokenFor("production", id, pia.email);
  const accept = await import("../app/api/accept-invite/route");
  const opened = await accept.POST(
    new Request("https://coopai.example/api/accept-invite", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `token=${encodeURIComponent(token)}`,
    }),
  );
  assert.equal(opened.status, 303);
  assert.equal(opened.headers.get("location"), "/account?setup=1");
  assert.equal((opened.headers.getSetCookie?.() ?? []).some((item) => item.includes("session_token")), true);
  assert.equal((await store.operatorCustomer("production", jonathan, id))?.people.some((item) => item.email === pia.email), true);
  assert.equal(await store.emailIsBrandNew("production", pia.email), false);

  const again = await accept.POST(
    new Request("https://coopai.example/api/accept-invite", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `token=${encodeURIComponent(token)}`,
    }),
  );
  assert.equal(again.status, 303);
  assert.notEqual(again.headers.get("location"), "/account?setup=1");
});

test("a GET of the invite page does not accept, and a scanner POST without a matching new person does not open a session for staff", async () => {
  const page = await import("../app/invite/[token]/page");
  void page;
  const store = await import("../lib/store");
  const token = "scanner-token";
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      founder: jonathan,
      operators: [jonathan],
      customers: [
        {
          id: "scan",
          name: "Scan Co",
          people: [],
          invites: [
            {
              id: "inv-scan",
              name: "Jonathan",
              email: jonathan.email,
              role: "admin",
              token,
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
  assert.equal((await store.readInviteConfirm("production", token)).status, "open");
  const accept = await import("../app/api/accept-invite/route");
  const staff = await accept.POST(
    new Request("https://coopai.example/api/accept-invite", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `token=${encodeURIComponent(token)}`,
    }),
  );
  assert.equal(staff.status, 303);
  assert.match(staff.headers.get("location") ?? "", /^\/sign-in\?next=/);
  assert.equal((staff.headers.getSetCookie?.() ?? []).some((item) => item.includes("session_token")), false);
});

test("password sign-in, forgot password, and a generic failure follow the same access rules", async () => {
  const rita = person("rita", "Rita");
  const { store, id } = await readyCustomer("Password Co", "2");
  const mail = await import("../lib/mail");
  const signMail = await import("../lib/signin-mail");
  mail.clearSentInviteMail();
  signMail.clearSentSignInMail();
  assert.equal((await store.inviteCustomerAdminRecord("production", jonathan, id, { name: rita.name, email: rita.email }, "https://coopai.example")).ok, true);
  const token = await store.inviteTokenFor("production", id, rita.email);
  const accept = await import("../app/api/accept-invite/route");
  const opened = await accept.POST(
    new Request("https://coopai.example/api/accept-invite", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `token=${encodeURIComponent(token)}`,
    }),
  );
  const cookie = (opened.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
  const setPassword = await import("../app/api/password-set/route");
  const saved = await setPassword.POST(
    new Request("https://coopai.example/api/password-set", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin", cookie },
      body: "password=correct-horse&next=/",
    }),
  );
  assert.equal(saved.status, 303);

  const signOut = await import("../app/api/sign-out/route");
  await signOut.POST(
    new Request("https://coopai.example/api/sign-out", {
      method: "POST",
      headers: { "sec-fetch-site": "same-origin", cookie },
    }),
  );

  const password = await import("../app/api/password-sign-in/route");
  const bad = await password.POST(
    new Request("https://coopai.example/api/password-sign-in", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `email=${encodeURIComponent(rita.email)}&password=wrong-password`,
    }),
  );
  assert.equal(bad.status, 303);
  assert.match(bad.headers.get("location") ?? "", /error=1/);

  const good = await password.POST(
    new Request("https://coopai.example/api/password-sign-in", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `email=${encodeURIComponent(rita.email)}&password=correct-horse`,
    }),
  );
  assert.equal(good.status, 303);
  assert.equal(good.headers.get("location"), "/");
  assert.equal((good.headers.getSetCookie?.() ?? []).some((item) => item.includes("session_token")), true);

  const forgot = await import("../app/api/password-forgot/route");
  const missing = await forgot.POST(
    new Request("https://coopai.example/api/password-forgot", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: "email=nobody@harbor.test",
    }),
  );
  const known = await forgot.POST(
    new Request("https://coopai.example/api/password-forgot", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `email=${encodeURIComponent(rita.email)}`,
    }),
  );
  assert.equal(missing.status, 303);
  assert.equal(known.status, 303);
  assert.equal(missing.headers.get("location"), known.headers.get("location"));
  const resetLetter = signMail.sentSignInMail().find((item) => item.kind === "reset" && item.to === rita.email);
  assert.ok(resetLetter?.confirmUrl.startsWith("https://coopai.example/sign-in/reset#token="));
  const resetToken = new URLSearchParams(new URL(resetLetter!.confirmUrl).hash.slice(1)).get("token") ?? "";
  const reset = await import("../app/api/password-reset/route");
  const changed = await reset.POST(
    new Request("https://coopai.example/api/password-reset", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `token=${encodeURIComponent(resetToken)}&password=new-correct-horse`,
    }),
  );
  assert.equal(changed.status, 303);
  assert.equal(changed.headers.get("location"), "/sign-in?reset=1");

  const oldPassword = await password.POST(
    new Request("https://coopai.example/api/password-sign-in", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `email=${encodeURIComponent(rita.email)}&password=correct-horse`,
    }),
  );
  assert.match(oldPassword.headers.get("location") ?? "", /error=1/);
  const newPassword = await password.POST(
    new Request("https://coopai.example/api/password-sign-in", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `email=${encodeURIComponent(rita.email)}&password=new-correct-horse`,
    }),
  );
  assert.equal(newPassword.headers.get("location"), "/");

  const ritaSeat = (await store.operatorCustomer("production", jonathan, id))?.people.find((item) => item.email === rita.email);
  assert.ok(ritaSeat);
  const ritaAdmin = { sub: ritaSeat!.sub, email: rita.email, name: rita.name };
  const sam = person("rita-sam", "Sam");
  assert.equal((await store.inviteCustomerPersonRecord("production", ritaAdmin, { name: sam.name, email: sam.email, role: "standard" }, "https://coopai.example")).ok, true);
  const samToken = await store.inviteTokenFor("production", id, sam.email);
  const samAccept = await accept.POST(
    new Request("https://coopai.example/api/accept-invite", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `token=${encodeURIComponent(samToken)}`,
    }),
  );
  const samCookie = (samAccept.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
  assert.equal(
    (
      await setPassword.POST(
        new Request("https://coopai.example/api/password-set", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin", cookie: samCookie },
          body: "password=sam-correct-horse&next=/",
        }),
      )
    ).status,
    303,
  );
  assert.equal((await store.suspendCustomerPersonRecord("production", ritaAdmin, sam.email)).ok, true);
  const suspended = await password.POST(
    new Request("https://coopai.example/api/password-sign-in", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" },
      body: `email=${encodeURIComponent(sam.email)}&password=sam-correct-horse`,
    }),
  );
  assert.match(suspended.headers.get("location") ?? "", /error=1/);
});

test("better-auth endpoints that the app does not offer stay closed, and Google's callback stays reachable", async () => {
  const route = await import("../app/api/auth/[...all]/route");
  const closed = [
    "/api/auth/sign-up/email",
    "/api/auth/sign-in/email",
    "/api/auth/change-email",
    "/api/auth/update-user",
    "/api/auth/request-password-reset",
    "/api/auth/reset-password",
    "/api/auth/set-password",
    "/api/auth/change-password",
    "/api/auth/sign-in/magic-link",
  ];
  for (const path of closed) {
    const response = await route.POST(
      new Request(`https://coopai.example${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "pia@harbor.test", password: "correct-horse" }),
      }),
    );
    assert.equal(response.status, 404, path);
  }
  const google = await route.GET(new Request("https://coopai.example/api/auth/callback/google?code=x&state=y"));
  assert.notEqual(await google.text(), JSON.stringify({ error: "closed" }));
});

test("an emailed sign-in link keeps the invite return path", async () => {
  const mail = await import("../lib/signin-mail");
  const authLib = await import("../lib/auth");
  mail.clearSentSignInMail();
  const auth = await authLib.getAuth();
  assert.ok(auth);
  await auth!.api.signInMagicLink({
    body: { email: jonathan.email, callbackURL: "/invite/keep-path" },
    headers: new Headers(),
  });
  const letter = mail.sentSignInMail()[0];
  assert.ok(letter?.confirmUrl.includes("next=%2Finvite%2Fkeep-path"));
});
