import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";

export type StaffSession = { email: string; name: string; sub: string };

type LinkRow = { hash: string; email: string; expires: number };
type SessionRow = { hash: string; email: string; name: string; sub: string; expires: number };
type Store = { links: LinkRow[]; sessions: SessionRow[] };

const COOKIE = "coopai-staff";

function storePath() {
  return process.env.VENDOR_STORE?.trim() || path.join(process.cwd(), "data", "vendor.json");
}

function readStore(): Store {
  try {
    const parsed = JSON.parse(readFileSync(storePath(), "utf8")) as Store;
    return { links: parsed.links ?? [], sessions: parsed.sessions ?? [] };
  } catch {
    return { links: [], sessions: [] };
  }
}

function writeStore(store: Store) {
  const file = storePath();
  mkdirSync(path.dirname(file), { recursive: true });
  const now = Date.now();
  writeFileSync(
    file,
    JSON.stringify({
      links: store.links.filter((row) => row.expires > now),
      sessions: store.sessions.filter((row) => row.expires > now),
    }),
  );
}

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function issueSignInLink(email: string) {
  const token = randomBytes(24).toString("base64url");
  const store = readStore();
  store.links.push({ hash: hash(token), email, expires: Date.now() + 15 * 60 * 1000 });
  writeStore(store);
  return token;
}

export function peekSignInLink(token: string) {
  const store = readStore();
  const row = store.links.find((item) => item.hash === hash(token) && item.expires > Date.now());
  return row?.email ?? "";
}

export function takeSignInLink(token: string) {
  const store = readStore();
  const index = store.links.findIndex((item) => item.hash === hash(token) && item.expires > Date.now());
  if (index < 0) return "";
  const email = store.links[index].email;
  store.links.splice(index, 1);
  writeStore(store);
  return email;
}

export function openSession(staff: StaffSession) {
  const token = randomBytes(24).toString("base64url");
  const store = readStore();
  store.sessions.push({
    hash: hash(token),
    email: staff.email,
    name: staff.name,
    sub: staff.sub,
    expires: Date.now() + 12 * 60 * 60 * 1000,
  });
  writeStore(store);
  return token;
}

export function sessionCookie(token: string) {
  const secure = (process.env.COOPAI_VENDOR_ORIGIN ?? "").startsWith("https://");
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function clearSessionCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export async function currentStaff(): Promise<StaffSession | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value ?? "";
  if (!token) return null;
  const store = readStore();
  const row = store.sessions.find((item) => item.hash === hash(token) && item.expires > Date.now());
  if (!row) return null;
  return { email: row.email, name: row.name, sub: row.sub };
}

export function closeSession(token: string) {
  const store = readStore();
  store.sessions = store.sessions.filter((item) => item.hash !== hash(token));
  writeStore(store);
}

export function staffCookieName() {
  return COOKIE;
}
