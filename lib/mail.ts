import { INVITE_FROM, inviteEmailBody, inviteEmailHtml, inviteEmailSubject, type InviteLetter } from "./invite";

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
  sent.push(mail);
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

export function appOrigin(host: string | null, proto: string | null) {
  const named = process.env.COOPAI_APP_ORIGIN?.trim();
  if (named) return named.replace(/\/$/, "");
  if (!host) return "";
  const scheme = proto === "http" ? "http" : "https";
  return `${scheme}://${host}`;
}

export function inviteNotice(sent: boolean, again: boolean) {
  if (!sent) return "invite-saved";
  return again ? "invite-resent" : "invite-sent";
}
