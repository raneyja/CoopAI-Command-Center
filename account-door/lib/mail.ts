import { writeFile } from "node:fs/promises";
import { fixedOrigin, mailReady, publishedHost } from "./config";

const FROM = "welcome@coopai.space";

function localMailAllowed() {
  return !publishedHost();
}

export async function sendSignInMail(to: string, confirmUrl: string) {
  const origin = fixedOrigin();
  if (!origin || !confirmUrl.startsWith(`${origin}/`)) {
    return { sent: false };
  }
  if (mailReady()) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM,
        to: [to],
        subject: "Your sign-in link",
        text: `Open this link, then press Continue to sign in:\n${confirmUrl}\n`,
        html: `<p>Open this link, then press Continue to sign in:</p><p><a href="${confirmUrl}">Continue</a></p>`,
      }),
    });
    return { sent: response.ok };
  }
  if (!localMailAllowed()) return { sent: false };
  await writeFile(".local-mail.json", JSON.stringify({ to, confirmUrl }), { mode: 0o600 });
  return { sent: true };
}
