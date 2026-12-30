import { INVITE_FROM } from "./invite";
import { appPublicOrigin, publishedHost } from "./origin";

const sent: { to: string; confirmUrl: string }[] = [];

export function sentSignInMail() {
  return sent.map((item) => ({ ...item }));
}

export function clearSentSignInMail() {
  sent.length = 0;
}

export async function sendSignInMail(to: string, confirmUrl: string) {
  const origin = appPublicOrigin();
  if (!origin || !confirmUrl.startsWith(`${origin}/`)) return { sent: false };
  if (!publishedHost() && (process.env.NODE_TEST_CONTEXT || process.env.NODE_ENV === "test" || process.env.COOPAI_E2E_MAIL)) {
    sent.push({ to, confirmUrl });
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
      subject: "Your CoopAI sign-in link",
      text: `Open this link, then press Continue to sign in:\n${confirmUrl}\n`,
      html: `<p>Open this link, then press Continue to sign in:</p><p><a href="${confirmUrl}">Continue</a></p>`,
    }),
  });
  return { sent: response.ok };
}
