import { emailKey } from "./members";
import type { CustomerInvite, Person } from "./types";

export const INVITE_DAYS = 7;
export const INVITE_FROM = "welcome@coopai.space";

export type InviteLetter = {
  name: string;
  email: string;
  company: string;
  invitedBy: string;
  link: string;
};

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

export function inviteFirstName(name: string) {
  return name.replace(/\s+/g, " ").trim().split(" ")[0] ?? "";
}

export function inviteEmailSubject(input: { invitedBy: string; company: string }) {
  return `${input.invitedBy} invited you to ${input.company}`;
}

export function inviteEmailBody(input: InviteLetter) {
  return [
    `Hi ${inviteFirstName(input.name)},`,
    "",
    `${input.invitedBy} invited you to ${input.company} on CoopAI.`,
    "",
    "Confirm with this email address:",
    input.email,
    "",
    "Confirm invite:",
    input.link,
    "",
    "This link lasts 7 days.",
    "If you were not expecting this invite, you can ignore it.",
  ].join("\n");
}

export function inviteEmailHtml(input: InviteLetter) {
  const first = escapeHtml(inviteFirstName(input.name));
  const invitedBy = escapeHtml(input.invitedBy);
  const company = escapeHtml(input.company);
  const email = escapeHtml(input.email);
  const link = escapeHtml(input.link);
  return [
    `<p>Hi ${first},</p>`,
    `<p>${invitedBy} invited you to ${company} on CoopAI.</p>`,
    `<p>Confirm with this email address:<br>${email}</p>`,
    `<p><a href="${link}" style="display:inline-block;padding:10px 16px;background:#1f1f1f;color:#ffffff;text-decoration:none;border-radius:8px;">Confirm invite</a></p>`,
    `<p>${link}</p>`,
    `<p>This link lasts 7 days.</p>`,
    `<p>If you were not expecting this invite, you can ignore it.</p>`,
  ].join("");
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
