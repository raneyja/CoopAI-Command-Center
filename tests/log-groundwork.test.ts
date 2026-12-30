import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { setClock } from "../lib/clock";
import type { AuditLine, Person } from "../lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-log-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const jonathan: Person = { sub: "user:jonathan", email: "jonathan@example.com", name: "Jonathan" };

test.afterEach(() => {
  setClock(null);
});

test("each new log line stores actor, action, email, and time, and old lines stay readable", async () => {
  setClock("2026-12-30T18:00:00.000Z");
  writeFileSync(
    process.env.COOPAI_STORE!,
    JSON.stringify({
      projects: [],
      customers: [],
      audit: [
        {
          id: "old-line",
          customerId: "held",
          at: "2026-12-01T12:00:00.000Z",
          who: "Jonathan",
          what: "Sent an invite to old@example.com",
        },
      ],
    }),
  );
  const store = await import("../lib/store");
  await store.ensureFounder("production", jonathan);
  const created = await store.createCustomerAccount("production", jonathan, "Log Co");
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, created.id, {
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        seats: "3",
        status: "active",
      })
    ).ok,
    true,
  );
  assert.equal(
    (await store.inviteCustomerAdminRecord("production", jonathan, created.id, { name: "Ada", email: "ada@example.com" }, "https://coopai.example")).ok,
    true,
  );
  const listed = await store.operatorCustomer("production", jonathan, created.id);
  const inviteId = listed?.invites[0]?.id ?? "";
  assert.equal((await store.resendCustomerInviteRecord("production", jonathan, created.id, inviteId, "https://coopai.example")).ok, true);
  const afterResend = await store.operatorCustomer("production", jonathan, created.id);
  const resentId = afterResend?.invites[0]?.id ?? "";
  assert.equal((await store.cancelCustomerInviteRecord("production", jonathan, created.id, resentId)).ok, true);
  assert.equal(
    (
      await store.saveSubscriptionRecord("production", jonathan, created.id, {
        startDate: "2026-02-01",
        endDate: "2027-01-31",
        seats: "3",
        status: "active",
      })
    ).ok,
    true,
  );

  const log = await store.operatorCustomerLog("production", jonathan, created.id);
  const lines = log?.lines ?? [];
  const send = lines.find((line) => line.what === "Sent an invite to ada@example.com");
  const resent = lines.find((line) => line.what === "Resent an invite to ada@example.com");
  const revoked = lines.find((line) => line.what === "Revoked the invite to ada@example.com");
  const start = lines.find((line) => line.what === "Changed the start date to 2026-02-01");
  const end = lines.find((line) => line.what === "Changed the end date to 2027-01-31");
  assert.ok(send && resent && revoked && start && end);
  assert.equal(send?.actorId, jonathan.sub);
  assert.equal(send?.action, "invite-send");
  assert.equal(send?.targetEmail, "ada@example.com");
  assert.equal(send?.at, "2026-12-30T18:00:00.000Z");
  assert.equal(resent?.action, "invite-resend");
  assert.equal(revoked?.action, "invite-revoke");
  assert.equal(start?.action, "start-date-change");
  assert.equal(end?.action, "end-date-change");

  const saved = JSON.parse(readFileSync(process.env.COOPAI_STORE!, "utf8")) as { audit?: AuditLine[] };
  saved.audit = saved.audit ?? [];
  saved.audit.push({
    id: "old-line",
    customerId: created.id,
    at: "2026-12-01T12:00:00.000Z",
    who: "Jonathan",
    what: "Sent an invite to old@example.com",
  });
  writeFileSync(process.env.COOPAI_STORE!, JSON.stringify(saved, null, 2));
  const again = await store.operatorCustomerLog("production", jonathan, created.id);
  const readable = (again?.lines ?? []).find((line) => line.id === "old-line");
  assert.equal(readable?.who, "Jonathan");
  assert.equal(readable?.what, "Sent an invite to old@example.com");
  assert.equal(readable?.targetEmail, "old@example.com");
  assert.ok(readable?.when);
});
