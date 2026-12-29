import { INVITE_FROM, inviteEmailBody, inviteEmailSubject } from "./invite";

export type InviteMail = {
  from: string;
  to: string;
  subject: string;
  text: string;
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

export async function sendInviteMail(input: {
  to: string;
  company: string;
  invitedBy: string;
  link: string;
}): Promise<{ sent: boolean }> {
  const mail: InviteMail = {
    from: INVITE_FROM,
    to: input.to,
    subject: inviteEmailSubject(input.company),
    text: inviteEmailBody({ company: input.company, invitedBy: input.invitedBy, link: input.link }),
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
