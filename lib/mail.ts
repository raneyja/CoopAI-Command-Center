import { INVITE_FROM, inviteEmailBody, inviteEmailHtml, inviteEmailSubject, type InviteLetter } from "./invite";
import { publishedHost } from "./origin";

export type InviteMail = {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
};

const sent: InviteMail[] = [];

export function mailCredentialPresent() {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function sentInviteMail() {
  return sent.map((item) => ({ ...item }));
}

export function clearSentInviteMail() {
  sent.length = 0;
}

export async function sendInviteMail(input: InviteLetter): Promise<{ sent: boolean }> {
  const mail: InviteMail = {
    from: INVITE_FROM,
    to: input.email,
    subject: inviteEmailSubject({ invitedBy: input.invitedBy, company: input.company }),
    text: inviteEmailBody(input),
    html: inviteEmailHtml(input),
  };
  if (keepSentMail()) sent.push(mail);
  if (!publishedHost() && process.env.COOPAI_E2E_INVITE) {
    const { writeFileSync } = await import("node:fs");
    writeFileSync(process.env.COOPAI_E2E_INVITE, input.link);
  }
  if (!mailCredentialPresent()) return { sent: false };
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: mail.from,
      to: [mail.to],
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    }),
  });
  return { sent: response.ok };
}

export function inviteNotice(sent: boolean, again: boolean) {
  if (!sent) return "invite-saved";
  return again ? "invite-resent" : "invite-sent";
}

function keepSentMail() {
  return Boolean(process.env.NODE_TEST_CONTEXT) || process.env.NODE_ENV === "test";
}
