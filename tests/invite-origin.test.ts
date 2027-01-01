import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-origin-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");
delete process.env.COOPAI_APP_ORIGIN;

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };

test("invite links use the fixed public origin when provider host headers are present", async () => {
  const previousApp = process.env.CURSOR_APP_ID;
  const previousOrigin = process.env.COOPAI_APP_ORIGIN;
  process.env.CURSOR_APP_ID = "app_test_published";
  delete process.env.COOPAI_APP_ORIGIN;
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      projects: [],
      founder: jonathan,
      operators: [jonathan],
    }),
  );

  const origin = await import("../lib/origin");
  const store = await import("../lib/store");
  const mail = await import("../lib/mail");

  const headers = {
    host: "provider.internal",
    "x-forwarded-host": "provider.internal",
    origin: "https://provider.internal",
    "x-forwarded-proto": "https",
  };
  assert.equal(headers.host, "provider.internal");
  assert.equal(origin.appPublicOrigin(), "https://app.coopai.space");
  assert.equal(origin.appPublicOrigin().includes("provider.internal"), false);

  await store.ensureFounder("production", jonathan);
  const created = await store.createCustomerAccount("production", jonathan, "Origin Co");
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, created.id, {
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        seats: "2",
        status: "active",
      })
    ).ok,
    true,
  );

  mail.clearSentInviteMail();
  const invited = await store.inviteCustomerAdminRecord(
    "production",
    jonathan,
    created.id,
    { name: "Ada", email: "ada@example.com" },
    `https://${headers["x-forwarded-host"]}`,
  );
  assert.equal(invited.ok, true);
  const first = mail.sentInviteMail()[0];
  assert.match(first?.text ?? "", /https:\/\/app\.coopai\.space\/invite\//);
  assert.equal((first?.text ?? "").includes("provider.internal"), false);

  const customer = await store.operatorCustomer("production", jonathan, created.id);
  const inviteId = customer?.invites[0]?.id ?? "";
  const resent = await store.resendCustomerInviteRecord(
    "production",
    jonathan,
    created.id,
    inviteId,
    `https://${headers.host}`,
  );
  assert.equal(resent.ok, true);
  const second = mail.sentInviteMail()[1];
  assert.match(second?.text ?? "", /https:\/\/app\.coopai\.space\/invite\//);
  assert.equal((second?.text ?? "").includes("provider.internal"), false);

  const token = await store.inviteTokenFor("production", created.id, "ada@example.com");
  const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
  assert.equal((await store.confirmInviteRecord("production", ada, token)).ok, true);
  mail.clearSentInviteMail();
  const personInvite = await store.inviteCustomerPersonRecord(
    "production",
    ada,
    { name: "Sam", email: "sam@example.com", role: "standard" },
    `https://${headers.origin?.replace("https://", "")}`,
  );
  assert.equal(personInvite.ok, true);
  const third = mail.sentInviteMail()[0];
  assert.match(third?.text ?? "", /https:\/\/app\.coopai\.space\/invite\//);
  const listed = await store.customerPeople("production", ada);
  const personInviteId = listed?.invites[0]?.id ?? "";
  const personResent = await store.resendCustomerPersonInviteRecord(
    "production",
    ada,
    personInviteId,
    "https://provider.internal",
  );
  assert.equal(personResent.ok, true);
  const fourth = mail.sentInviteMail()[1];
  assert.match(fourth?.text ?? "", /https:\/\/app\.coopai\.space\/invite\//);
  assert.equal((fourth?.text ?? "").includes("provider.internal"), false);

  if (previousApp) process.env.CURSOR_APP_ID = previousApp;
  else delete process.env.CURSOR_APP_ID;
  if (previousOrigin) process.env.COOPAI_APP_ORIGIN = previousOrigin;
  else delete process.env.COOPAI_APP_ORIGIN;
});

test("COOPAI_APP_ORIGIN overrides the published constant", async () => {
  const previousApp = process.env.CURSOR_APP_ID;
  const previousOrigin = process.env.COOPAI_APP_ORIGIN;
  process.env.CURSOR_APP_ID = "app_test_published";
  process.env.COOPAI_APP_ORIGIN = "https://coopai.example/";
  const origin = await import("../lib/origin");
  assert.equal(origin.appPublicOrigin(), "https://coopai.example");
  if (previousApp) process.env.CURSOR_APP_ID = previousApp;
  else delete process.env.CURSOR_APP_ID;
  if (previousOrigin) process.env.COOPAI_APP_ORIGIN = previousOrigin;
  else delete process.env.COOPAI_APP_ORIGIN;
});

test("published customer origin and Google callback use the custom domain", async () => {
  const previousApp = process.env.CURSOR_APP_ID;
  const previousOrigin = process.env.COOPAI_APP_ORIGIN;
  process.env.CURSOR_APP_ID = "app_test_published";
  delete process.env.COOPAI_APP_ORIGIN;
  const origin = await import("../lib/origin");
  assert.equal(origin.PUBLISHED_APP_ORIGIN, "https://app.coopai.space");
  assert.equal(origin.appPublicOrigin(), "https://app.coopai.space");
  assert.equal(`${origin.appPublicOrigin()}/api/auth/callback/google`, "https://app.coopai.space/api/auth/callback/google");
  if (previousApp) process.env.CURSOR_APP_ID = previousApp;
  else delete process.env.CURSOR_APP_ID;
  if (previousOrigin) process.env.COOPAI_APP_ORIGIN = previousOrigin;
  else delete process.env.COOPAI_APP_ORIGIN;
});

test("published team origin, staff links, and Google callback use the custom domain", async () => {
  const previousApp = process.env.CURSOR_APP_ID;
  const previousOrigin = process.env.COOPAI_VENDOR_ORIGIN;
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.CURSOR_APP_ID = "app_test_published";
  delete process.env.COOPAI_VENDOR_ORIGIN;
  const origin = await import("../lib/origin");
  assert.equal(origin.PUBLISHED_VENDOR_ORIGIN, "https://customers.coopai.space");
  assert.equal(origin.vendorPublicOrigin(), "https://customers.coopai.space");
  assert.equal(
    `${origin.vendorPublicOrigin()}/api/google/callback`,
    "https://customers.coopai.space/api/google/callback",
  );
  assert.equal(
    `${origin.vendorPublicOrigin()}/sign-in/confirm`,
    "https://customers.coopai.space/sign-in/confirm",
  );
  if (previousApp) process.env.CURSOR_APP_ID = previousApp;
  else delete process.env.CURSOR_APP_ID;
  if (previousOrigin) process.env.COOPAI_VENDOR_ORIGIN = previousOrigin;
  else delete process.env.COOPAI_VENDOR_ORIGIN;
  if (previousNodeEnv) process.env.NODE_ENV = previousNodeEnv;
});

test("COOPAI_VENDOR_ORIGIN overrides the published team constant", async () => {
  const previousApp = process.env.CURSOR_APP_ID;
  const previousOrigin = process.env.COOPAI_VENDOR_ORIGIN;
  process.env.CURSOR_APP_ID = "app_test_published";
  process.env.COOPAI_VENDOR_ORIGIN = "https://team.example/";
  const origin = await import("../lib/origin");
  assert.equal(origin.vendorPublicOrigin(), "https://team.example");
  if (previousApp) process.env.CURSOR_APP_ID = previousApp;
  else delete process.env.CURSOR_APP_ID;
  if (previousOrigin) process.env.COOPAI_VENDOR_ORIGIN = previousOrigin;
  else delete process.env.COOPAI_VENDOR_ORIGIN;
});

test("customer server actions allow the custom domain and the previous grok.bot hosts", async () => {
  const origin = await import("../lib/origin");
  const nextConfig = (await import("../next.config")).default;
  const allowed = nextConfig.experimental?.serverActions?.allowedOrigins ?? [];
  assert.deepEqual(allowed, [...origin.SERVER_ACTION_ALLOWED_ORIGINS]);
  assert.equal(allowed.includes("app.coopai.space"), true);
  assert.equal(allowed.includes("coopai-command-center-1-0.apps.grok.bot"), true);
  assert.equal(allowed.includes("*.apps.grok.bot"), true);
});
