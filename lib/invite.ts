import { emailKey } from "./members";
import type { CustomerInvite, Person } from "./types";

export const INVITE_DAYS = 7;
export const INVITE_FROM = "welcome@coopai.space";

export function newInviteToken() {
  return crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
}

export function inviteExpiry(from = new Date()) {
  return new Date(from.getTime() + INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function inviteExpired(invite: CustomerInvite, now = new Date()) {
  if (!invite.expiresAt) return true;
  return new Date(invite.expiresAt).getTime() <= now.getTime();
}

export function inviteEmailMatches(invite: CustomerInvite, person: Person) {
  const invited = emailKey(invite.email);
  const signed = emailKey(person.email);
  return Boolean(invited) && invited === signed;
}

export function inviteEmailBody(input: { company: string; invitedBy: string; link: string }) {
  return [
    `You are invited to ${input.company} on CoopAI.`,
    `${input.invitedBy} invited you.`,
    "Confirm with the account you use to open CoopAI:",
    input.link,
    "This link lasts 7 days.",
  ].join("\n");
}

export function inviteEmailSubject(company: string) {
  return `Confirm your invite to ${company}`;
}
