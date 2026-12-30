import { addMonths, clockNow } from "./clock";
import { longDate } from "./import";
import { inviteExpired } from "./invite";
import type { AuditLine, Customer } from "./types";

export const LOG_KEEP_MONTHS = 12;

export type AuditStore = {
  customers?: Customer[];
  audit?: AuditLine[];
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

export function writeAudit(store: AuditStore, customerId: string, who: string, what: string) {
  keepAudit(store);
  const line: AuditLine = {
    id: crypto.randomUUID(),
    customerId,
    at: clockNow().toISOString(),
    who: cleanWho(who),
    what: cleanWhat(what),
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
    }));
}

export function settleInvites(store: AuditStore, now = clockNow()) {
  let changed = false;
  for (const customer of store.customers ?? []) {
    for (const invite of customer.invites ?? []) {
      if (invite.expiredLogged || !inviteExpired(invite, now)) continue;
      invite.expiredLogged = true;
      writeAudit(store, customer.id, invite.invitedBy || "CoopAI", `Invite to ${invite.email} expired`);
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

function cleanWho(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 80) || "Someone";
}

function cleanWhat(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 200);
}
