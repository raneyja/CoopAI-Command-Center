import { randomBytes } from "node:crypto";
import { askCustomer } from "@/lib/door-client";
import { cookieSecure, vendorOrigin } from "@/lib/origin";

export async function POST() {
  const config = await askCustomer("/api/staff/config", {});
  if (config.unreachable) return new Response(null, { status: 303, headers: { Location: "/sign-in?error=reach" } });
  const payload = config.payload as { google?: boolean; googleClientId?: string } | null;
  if (!payload?.google || !payload.googleClientId) {
    return new Response(null, { status: 303, headers: { Location: "/sign-in?error=1" } });
  }
  const state = randomBytes(16).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", payload.googleClientId);
  url.searchParams.set("redirect_uri", `${vendorOrigin()}/api/google/callback`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("prompt", "select_account");
  url.searchParams.set("state", state);
  const cookie = `coopai-staff-state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${cookieSecure() ? "; Secure" : ""}`;
  return new Response(null, { status: 303, headers: { Location: url.toString(), "Set-Cookie": cookie } });
}
