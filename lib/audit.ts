import { addMonths, clockNow } from "./clock";
import { longDate } from "./import";
import { inviteExpired } from "./invite";
import type { AuditLine, Customer, Person } from "./types";

export const LOG_KEEP_MONTHS = 12;

export type AuditStore = {
  customers?: Customer[];
  audit?: AuditLine[];
};

export type AuditActor = Person | string;

export type AuditDetail = {
  action?: string;
  targetEmail?: string;
};

export function keepAudit(store: AuditStore) {
  if (!Array.isArray(store.audit)) store.audit = [];
  const cutoff = addMonths(clockNow(), -LOG_KEEP_MONTHS).getTime();
  const kept = store.audit.filter((line) => {
    const at = Date.parse(line.at);
    return Number.isFinite(at) && at > cutoff;
  });
  const changed = kept.length !== store.audit.length;
  store.audit = kept;
  return changed;
}

export function writeAudit(store: AuditStore, customerId: string, actor: AuditActor, what: string, detail: AuditDetail = {}) {
  keepAudit(store);
  const who = typeof actor === "string" ? cleanWho(actor) : personWho(actor);
  const actorId = typeof actor === "string" ? "" : actor.sub?.trim() ?? "";
  const line: AuditLine = {
    id: crypto.randomUUID(),
    customerId,
    at: clockNow().toISOString(),
    who,
    what: cleanWhat(what),
    actorId,
    action: cleanAction(detail.action || actionFromWhat(what)),
    targetEmail: cleanEmail(detail.targetEmail ?? emailFromWhat(what)),
  };
  store.audit = store.audit ?? [];
  store.audit.push(line);
  return line;
}

export function logLines(store: AuditStore, customerId: string, includeOperator: boolean) {
  keepAudit(store);
  return (store.audit ?? [])
    .filter((line) => line.customerId === customerId || (includeOperator && line.customerId === ""))
    .slice()
    .sort((left, right) => right.at.localeCompare(left.at) || right.id.localeCompare(left.id))
    .map((line) => ({
      id: line.id,
      who: line.who,
      what: line.what,
      when: whenLine(line.at),
      at: line.at,
      actorId: line.actorId ?? "",
      action: line.action ?? "",
      targetEmail: line.targetEmail || emailFromWhat(line.what),
    }));
}

export function settleInvites(store: AuditStore, now = clockNow()) {
  let changed = false;
  for (const customer of store.customers ?? []) {
    for (const invite of customer.invites ?? []) {
      if (invite.expiredLogged || !inviteExpired(invite, now)) continue;
      invite.expiredLogged = true;
      writeAudit(store, customer.id, invite.invitedBy || "CoopAI", `Invite to ${invite.email} expired`, {
        action: "invite-expired",
        targetEmail: invite.email,
      });
      changed = true;
    }
  }
  return changed;
}

export function whenLine(iso: string) {
  const date = iso.slice(0, 10);
  const time = iso.slice(11, 16);
  return time ? `${longDate(date)} · ${time}` : longDate(date);
}

export function personWho(person: { name?: string; email?: string }) {
  return person.name?.trim() || person.email?.trim() || "Someone";
}

export function emailFromWhat(what: string) {
  const match = what.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match?.[0] ?? "";
}

function actionFromWhat(what: string) {
  if (what.startsWith("Sent an invite")) return "invite-send";
  if (what.startsWith("Resent an invite")) return "invite-resend";
  if (what.startsWith("Revoked the invite")) return "invite-revoke";
  if (what.includes("expired")) return "invite-expired";
  if (what === "Accepted the invite") return "invite-accept";
  if (what === "Signed in") return "sign-in";
  if (what === "Access denied") return "access-denied";
  if (what.startsWith("Created ")) return "customer-create";
  if (what.startsWith("Changed seats")) return "seats-change";
  if (what.startsWith("Changed the start date")) return "start-date-change";
  if (what.startsWith("Changed the end date")) return "end-date-change";
  if (what.startsWith("Changed the subscription")) return "subscription-change";
  if (what.startsWith("Changed ") && what.includes(" to ")) return "role-change";
  if (what.startsWith("Assigned ")) return "project-assign";
  if (what.startsWith("Removed ") && what.includes(" from ")) return "project-remove";
  if (what.startsWith("Removed ")) return "person-remove";
  if (what.startsWith("Suspended ") || what.startsWith("CoopAI suspended ")) return "person-suspend";
  if (what.startsWith("Restored ") || what.startsWith("CoopAI restored ")) return "person-restore";
  if (what.startsWith("Revoked ") || what.startsWith("CoopAI revoked ")) return "person-revoke";
  if (what.startsWith("Added operator")) return "operator-add";
  if (what.startsWith("Removed operator")) return "operator-remove";
  if (what.startsWith("Imported ")) return "file-import";
  if (what.startsWith("Changed the mapping")) return "mapping-change";
  if (what.startsWith("Deleted files")) return "files-delete";
  return "other";
}

function cleanWho(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 80) || "Someone";
}

function cleanWhat(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 200);
}

function cleanAction(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 40);
}

function cleanEmail(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 120);
}
