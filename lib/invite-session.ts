import { createHash, randomBytes } from "node:crypto";
import { getAuth } from "./auth";
import { sql } from "./db";
import { emailMaySignIn } from "./signin-access";

export async function openInviteSession(email: string, name: string, headers: Headers, next: string) {
  if (!(await emailMaySignIn(email))) return null;
  const auth = await getAuth();
  if (!auth) return null;
  const token = randomBytes(24).toString("base64url");
  const stored = createHash("sha256").update(token).digest("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + 60_000);
  await sql(
    `insert into "verification" ("id", "identifier", "value", "expiresAt", "createdAt", "updatedAt")
     values ($1, $2, $3, $4, $5, $5)`,
    [crypto.randomUUID(), `magic-link:${stored}`, JSON.stringify({ type: "magic-link", email, name }), expires.toISOString(), now.toISOString()],
  );
  try {
    return await auth.api.magicLinkVerify({
      query: { token, callbackURL: next },
      headers,
      asResponse: true,
    });
  } catch {
    return null;
  }
}
