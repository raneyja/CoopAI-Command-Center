import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { sql } from "./db";
import { emailKey } from "./members";
import { vendorPublicOrigin, publishedHost } from "./origin";
import { INVITE_FROM } from "./invite";
import { takeRateLimit } from "./rate-limit";
import { doorStaffOnTeam, markTeamSiteOpened, staffRecord } from "./store";
import { dataStage } from "./signin-config";
import type { Person } from "./types";

const LINK_MS = 15 * 60 * 1000;
const SESSION_MS = 12 * 60 * 60 * 1000;
const sent: { to: string; confirmUrl: string }[] = [];

export function sentStaffMail() {
  return sent.map((item) => ({ ...item }));
}

export function clearStaffMail() {
  sent.length = 0;
}

export async function requestStaffLink(email: string) {
  const key = emailKey(email);
  if (!key) return { sent: false };
  const perEmail = await takeRateLimit(`staff-mail:${key}`, 5, 15 * 60 * 1000);
  if (!perEmail) return { sent: false };
  const stage = dataStage();
  if (!(await doorStaffOnTeam(stage, key))) return { sent: false };
  const overall = await takeRateLimit("staff-mail:all", 80, 15 * 60 * 1000);
  if (!overall) return { sent: false };
  const token = await issueStaffLink(key);
  const confirmUrl = `${vendorPublicOrigin()}/sign-in/confirm#token=${encodeURIComponent(token)}`;
  await sendStaffMail(key, confirmUrl);
  return { sent: true };
}

export async function exchangeStaffLink(token: string) {
  const email = await takeStaffLink(token);
  if (!email) return null;
  const staff = await staffRecord(dataStage(), email);
  if (!staff) return null;
  const session = await openStaffSession(staff.email);
  await markTeamSiteOpened(dataStage(), staff);
  return { session, staff };
}

export async function openStaffSessionFor(email: string) {
  const staff = await staffRecord(dataStage(), email);
  if (!staff) return "";
  return openStaffSession(staff.email);
}

export async function staffFromSession(token: string): Promise<Person | null> {
  const email = await emailForStaffSession(token);
  if (!email) return null;
  return staffRecord(dataStage(), email);
}

export async function closeStaffSession(token: string) {
  if (!token) return;
  await ensureStaffTables();
  await sql("delete from staff_sessions where hash = $1", [hash(token)]);
}

export async function closeStaffSessionsForEmail(email: string) {
  const key = emailKey(email);
  if (!key) return;
  await ensureStaffTables();
  await sql("delete from staff_sessions where email = $1", [key]);
  await sql("delete from staff_links where email = $1", [key]);
}

export async function finishStaffGoogle(input: { code: string; state: string; expectedState: string }) {
  if (!input.code || !input.state || !input.expectedState || input.state !== input.expectedState) return null;
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  if (!clientId || !clientSecret) return null;
  const redirect = `${vendorPublicOrigin()}/api/google/callback`;
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: input.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirect,
      grant_type: "authorization_code",
    }),
  });
  const tokens = (await tokenResponse.json().catch(() => null)) as { access_token?: string } | null;
  if (!tokens?.access_token) return null;
  const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  const profile = (await profileResponse.json().catch(() => null)) as {
    email?: string;
    email_verified?: boolean;
    name?: string;
  } | null;
  if (profile?.email_verified !== true) return null;
  const email = emailKey(profile.email ?? "");
  if (!email) return null;
  const staff = await staffRecord(dataStage(), email);
  if (!staff) return null;
  const session = await openStaffSession(staff.email);
  await markTeamSiteOpened(dataStage(), staff);
  return { session, staff };
}

async function issueStaffLink(email: string) {
  await ensureStaffTables();
  const token = randomBytes(24).toString("base64url");
  await sql("delete from staff_links where email = $1 or expires_at <= now()", [email]);
  await sql("insert into staff_links (hash, email, expires_at) values ($1, $2, $3)", [
    hash(token),
    email,
    new Date(Date.now() + LINK_MS).toISOString(),
  ]);
  return token;
}

export async function peekStaffLink(token: string) {
  if (!token) return "";
  await ensureStaffTables();
  const rows = await sql<{ email: string }>("select email from staff_links where hash = $1 and expires_at > now()", [hash(token)]);
  return rows[0]?.email ?? "";
}

async function takeStaffLink(token: string) {
  if (!token) return "";
  await ensureStaffTables();
  const rows = await sql<{ email: string }>(
    "delete from staff_links where hash = $1 and expires_at > now() returning email",
    [hash(token)],
  );
  return rows[0]?.email ?? "";
}

async function openStaffSession(email: string) {
  await ensureStaffTables();
  const token = randomBytes(24).toString("base64url");
  await sql("delete from staff_sessions where expires_at <= now()");
  await sql("insert into staff_sessions (hash, email, expires_at) values ($1, $2, $3)", [
    hash(token),
    emailKey(email),
    new Date(Date.now() + SESSION_MS).toISOString(),
  ]);
  return token;
}

async function emailForStaffSession(token: string) {
  if (!token) return "";
  await ensureStaffTables();
  const rows = await sql<{ email: string }>("select email from staff_sessions where hash = $1 and expires_at > now()", [hash(token)]);
  return rows[0]?.email ?? "";
}

async function sendStaffMail(to: string, confirmUrl: string) {
  const origin = vendorPublicOrigin();
  if (!origin || !confirmUrl.startsWith(`${origin}/`)) return { sent: false };
  if (!publishedHost() && (process.env.NODE_TEST_CONTEXT || process.env.NODE_ENV === "test" || process.env.COOPAI_E2E_MAIL)) {
    sent.push({ to, confirmUrl });
    if (process.env.COOPAI_E2E_MAIL) writeFileSync(process.env.COOPAI_E2E_MAIL, confirmUrl);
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
      subject: "Your CoopAI team sign-in link",
      text: `Open this link, then press Continue to sign in:\n${confirmUrl}\n`,
      html: `<p>Open this link, then press Continue to sign in:</p><p><a href="${confirmUrl}">Continue</a></p>`,
    }),
  });
  return { sent: response.ok };
}

async function ensureStaffTables() {
  await sql(`create table if not exists staff_links (
    hash text primary key,
    email text not null,
    expires_at timestamptz not null
  )`);
  await sql(`create table if not exists staff_sessions (
    hash text primary key,
    email text not null,
    expires_at timestamptz not null
  )`);
}

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
