import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { noticeText } from "../lib/notices";
import type { Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-invite-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");
process.env.COOPAI_APP_ORIGIN = "https://coopai.example";

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };
const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const other: Person = { sub: "user:other", email: "other@example.com", name: "Other" };
const stranger: Person = { sub: "user:stranger", email: "stranger@example.com", name: "Stranger" };

test("an operator invite stores the invite and the confirm puts the matching person on that company", async () => {
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      projects: [
        {
          id: "demo",
          name: "Demo job",
          owner: "Jonathan",
          timeZone: "America/Chicago",
          structureId: "hall",
          ranks: ["Hall"],
          locations: [],
          members: [{ id: "jonathan", sub: jonathan.sub, email: jonathan.email, name: "Jonathan", role: "admin" }],
          trades: [],
          companies: [],
          questions: [],
          datasets: [],
          dashboards: [],
          draft: null,
        },
      ],
    }),
  );
  const store = await import("../lib/store");
  const mail = await import("../lib/mail");
  await store.ensureFounder("production", jonathan);
  const created = await store.createCustomerAccount("production", jonathan, "North Hall Co");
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
    { name: "Ada", email: ada.email },
    "https://coopai.example",
  );
  assert.equal(invited.ok, true);
  const token = await store.inviteTokenFor("production", created.id, ada.email);
  assert.equal(token.length > 10, true);
  const open = await store.readInviteConfirm("production", token);
  assert.equal(open.status, "open");
  if (open.status === "open") assert.equal(open.company, "North Hall Co");

  const wrong = await store.confirmInviteRecord("production", other, token);
  assert.equal(wrong.ok, false);
  if (!wrong.ok) {
    assert.equal(wrong.code, "invite-email");
    assert.equal(wrong.name, ada.email);
    assert.equal(noticeText({ n: wrong.code, name: wrong.name }), "This invite is for ada@example.com.");
  }
  assert.equal(await store.inviteOnly("production", other), true);

  const confirmed = await store.confirmInviteRecord("production", ada, token);
  assert.equal(confirmed.ok, true);
  assert.equal(await store.inviteOnly("production", ada), false);
  assert.equal((await store.listProjects("production", ada)).length, 0);
  assert.equal((await store.operatorCustomer("production", jonathan, created.id))?.people[0]?.email, ada.email);
  assert.equal((await store.operatorCustomer("production", jonathan, created.id))?.hasAdmin, true);
  assert.equal((await store.listProjects("production", ada)).some((project) => project.name === "Demo job"), false);

  assert.equal((await store.projectFor("production", "demo", jonathan))?.name, "Demo job");
  assert.equal(await store.projectFor("production", "demo", ada), null);
  assert.equal(await store.listOperatorCustomers("production", ada), null);
});

test("an expired link is refused, and resend kills the old link", async () => {
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  const created = await store.createCustomerAccount("production", jonathan, "West Co");
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, created.id, {
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        seats: "1",
        status: "active",
      })
    ).ok,
    true,
  );
  assert.equal(
    (await store.inviteCustomerAdminRecord("production", jonathan, created.id, { name: "Blair", email: "blair@example.com" }, "https://coopai.example")).ok,
    true,
  );
  const first = await store.inviteTokenFor("production", created.id, "blair@example.com");
  assert.equal((await store.setInviteExpiry("production", first, "2020-01-01T00:00:00.000Z")).ok, true);
  assert.equal((await store.readInviteConfirm("production", first)).status, "expired");
  const expired = await store.confirmInviteRecord("production", { sub: "user:blair", email: "blair@example.com", name: "Blair" }, first);
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.code, "invite-expired");

  const customer = await store.operatorCustomer("production", jonathan, created.id);
  const inviteId = customer?.invites[0]?.id ?? "";
  assert.equal((await store.resendCustomerInviteRecord("production", jonathan, created.id, inviteId, "https://coopai.example")).ok, true);
  const second = await store.inviteTokenFor("production", created.id, "blair@example.com");
  assert.notEqual(second, first);
  assert.equal((await store.readInviteConfirm("production", first)).status, "missing");
  assert.equal((await store.confirmInviteRecord("production", { sub: "user:blair", email: "blair@example.com", name: "Blair" }, first)).ok, false);
  assert.equal((await store.readInviteConfirm("production", second)).status, "open");
});

test("a stranger with no invite sees invite only, and no account is created", async () => {
  const store = await import("../lib/store");
  const before = await store.listOperatorCustomers("production", jonathan);
  assert.equal(await store.inviteOnly("production", stranger), true);
  assert.equal((await store.listProjects("production", stranger)).length, 0);
  assert.equal((await store.createProjectRecord("production", { name: "Stranger job", structureId: "hall", copyFromId: "", person: stranger })).ok, false);
  const after = await store.listOperatorCustomers("production", jonathan);
  assert.equal(after?.length, before?.length);
  assert.equal(after?.some((customer) => customer.name === "Stranger"), false);
});

test("invite mail is sent from welcome@coopai.space when the mail credential is present", async () => {
  const store = await import("../lib/store");
  const mail = await import("../lib/mail");
  await store.ensureFounder("production", jonathan);
  const created = await store.createCustomerAccount("production", jonathan, "Mail Co");
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, created.id, {
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        seats: "1",
        status: "active",
      })
    ).ok,
    true,
  );

  const previous = process.env.RESEND_API_KEY;
  const calls: { url: string; body: string }[] = [];
  const original = globalThis.fetch;
  process.env.RESEND_API_KEY = "test-mail-key";
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: String(init?.body ?? "") });
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  try {
    mail.clearSentInviteMail();
    assert.equal(
      (await store.inviteCustomerAdminRecord("production", jonathan, created.id, { name: "Casey", email: "casey@example.com" }, "https://coopai.example")).ok,
      true,
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, "https://api.resend.com/emails");
    const body = JSON.parse(calls[0]?.body ?? "{}") as { from?: string; to?: string[]; subject?: string; text?: string; html?: string };
    assert.equal(body.from, "welcome@coopai.space");
    assert.deepEqual(body.to, ["casey@example.com"]);
    assert.equal(body.subject, "Jonathan invited you to Mail Co");
    assert.match(body.text ?? "", /^Hi Casey,/);
    assert.match(body.text ?? "", /Jonathan invited you to Mail Co on CoopAI\./);
    assert.match(body.text ?? "", /Confirm with this email address:\ncasey@example.com/);
    assert.match(body.text ?? "", /Confirm invite:\nhttps:\/\/coopai.example\/invite\//);
    assert.match(body.text ?? "", /This link lasts 7 days\./);
    assert.match(body.text ?? "", /If you were not expecting this invite, you can ignore it\./);
    assert.match(body.html ?? "", />Confirm invite</);
    assert.match(body.html ?? "", /href="https:\/\/coopai.example\/invite\//);
    assert.equal((body.html ?? "").includes("<p>https://coopai.example/invite/"), false);
    assert.equal((body.text ?? "").includes("Demo job"), false);
    assert.equal((body.text ?? "").toLowerCase().includes("dashboard"), false);
    assert.equal((body.html ?? "").toLowerCase().includes("dashboard"), false);
    assert.equal(noticeText({ n: "invite-sent" }), "The invite was sent.");
    assert.equal(noticeText({ n: "invite-resent" }), "The invite was sent again.");
    assert.equal(noticeText({ n: "invite-saved" }), "The invite was saved and the email did not send.");
  } finally {
    globalThis.fetch = original;
    if (previous) process.env.RESEND_API_KEY = previous;
    else delete process.env.RESEND_API_KEY;
  }
});

test("a customer admin invite and a resend use the same letter, and a missing mail credential does not claim a send", async () => {
  const store = await import("../lib/store");
  const mail = await import("../lib/mail");
  await store.ensureFounder("production", jonathan);
  const created = await store.createCustomerAccount("production", jonathan, "Letter Co");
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
  const riley: Person = { sub: "user:riley", email: "riley@example.com", name: "Riley" };
  assert.equal(
    (await store.inviteCustomerAdminRecord("production", jonathan, created.id, { name: "Riley Chen", email: riley.email }, "https://coopai.example")).ok,
    true,
  );
  const token = await store.inviteTokenFor("production", created.id, riley.email);
  assert.equal((await store.confirmInviteRecord("production", riley, token)).ok, true);

  const previous = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    mail.clearSentInviteMail();
    const invited = await store.inviteCustomerPersonRecord(
      "production",
      riley,
      { name: "Sam Reed", email: "sam@example.com", role: "standard" },
      "https://coopai.example",
    );
    assert.equal(invited.ok, true);
    if (invited.ok) assert.equal(invited.sent, false);
    const first = mail.sentInviteMail()[0];
    assert.equal(first?.from, "welcome@coopai.space");
    assert.equal(first?.subject, "Riley invited you to Letter Co");
    assert.match(first?.text ?? "", /^Hi Sam,/);
    assert.match(first?.text ?? "", /Riley invited you to Letter Co on CoopAI\./);
    assert.match(first?.text ?? "", /Confirm with this email address:\nsam@example.com/);
    assert.match(first?.html ?? "", />Confirm invite</);
    assert.match(first?.text ?? "", /https:\/\/coopai.example\/invite\//);
    assert.equal((first?.html ?? "").includes("<p>https://coopai.example/invite/"), false);

    const listed = await store.customerPeople("production", riley);
    const inviteId = listed?.invites[0]?.id ?? "";
    const resent = await store.resendCustomerPersonInviteRecord("production", riley, inviteId, "https://coopai.example");
    assert.equal(resent.ok, true);
    if (resent.ok) assert.equal(resent.sent, false);
    const second = mail.sentInviteMail()[1];
    assert.equal(second?.subject, "Riley invited you to Letter Co");
    assert.match(second?.text ?? "", /^Hi Sam,/);
    assert.notEqual(second?.text, first?.text);
  } finally {
    if (previous) process.env.RESEND_API_KEY = previous;
    else delete process.env.RESEND_API_KEY;
  }
});
