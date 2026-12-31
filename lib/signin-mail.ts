import { INVITE_FROM } from "./invite";
import { appPublicOrigin, publishedHost } from "./origin";

const sent: { to: string; confirmUrl: string; kind: "sign-in" | "reset" }[] = [];

export function sentSignInMail() {
  return sent.map((item) => ({ ...item }));
}

export function clearSentSignInMail() {
  sent.length = 0;
}

export async function sendSignInMail(to: string, confirmUrl: string) {
  return sendAccountMail(to, confirmUrl, "sign-in", "Your CoopAI sign-in link", "Open this link, then press Continue to sign in:");
}

export async function sendPasswordResetMail(to: string, resetUrl: string) {
  return sendAccountMail(to, resetUrl, "reset", "Reset your CoopAI password", "Open this link, then choose a new password:");
}

async function sendAccountMail(
  to: string,
  confirmUrl: string,
  kind: "sign-in" | "reset",
  subject: string,
  line: string,
) {
  const origin = appPublicOrigin();
  if (!origin || !confirmUrl.startsWith(`${origin}/`)) return { sent: false };
  if (!publishedHost() && (process.env.NODE_TEST_CONTEXT || process.env.NODE_ENV === "test" || process.env.COOPAI_E2E_MAIL)) {
    sent.push({ to, confirmUrl, kind });
    if (process.env.COOPAI_E2E_MAIL) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(process.env.COOPAI_E2E_MAIL, confirmUrl);
    }
  }
  if (!process.env.RESEND_API_KEY?.trim()) return { sent: false };
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: INVITE_FROM,
      to: [to],
      subject,
      text: `${line}\n${confirmUrl}\n`,
      html: `<p>${line}</p><p><a href="${confirmUrl}">Continue</a></p>`,
    }),
  });
  return { sent: response.ok };
}
