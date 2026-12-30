import { writeFileSync } from "node:fs";

const sent: { to: string; url: string }[] = [];

export function sentStaffMail() {
  return sent.map((item) => ({ ...item }));
}

export function clearStaffMail() {
  sent.length = 0;
}

export async function sendStaffLink(email: string, url: string) {
  sent.push({ to: email, url });
  const keep = process.env.VENDOR_MAIL_FILE?.trim();
  if (keep) writeFileSync(keep, url);
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { sent: false };
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "CoopAI <welcome@coopai.space>",
      to: [email],
      subject: "Your CoopAI team sign-in link",
      text: `Open this link to sign in to the CoopAI team site.\n\n${url}\n`,
    }),
  });
  return { sent: response.ok };
}

export function vendorOrigin() {
  return process.env.COOPAI_VENDOR_ORIGIN?.trim().replace(/\/$/, "") || "http://127.0.0.1:43111";
}

export function googleReady() {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}
