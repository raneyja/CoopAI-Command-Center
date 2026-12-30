import { emailIsStaff } from "@/lib/door-client";
import { googleReady, vendorOrigin } from "@/lib/mail";
import { openSession, sessionCookie } from "@/lib/session";

function fail() {
  return new Response(null, { status: 303, headers: { Location: "/sign-in?error=1" } });
}

export async function GET(request: Request) {
  if (!googleReady()) return fail();
  const code = new URL(request.url).searchParams.get("code") ?? "";
  if (!code) return fail();
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      redirect_uri: `${vendorOrigin()}/api/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  const tokens = (await tokenResponse.json().catch(() => null)) as { access_token?: string } | null;
  if (!tokens?.access_token) return fail();
  const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  const profile = (await profileResponse.json().catch(() => null)) as { email?: string; name?: string; sub?: string } | null;
  const email = profile?.email?.trim().toLowerCase() ?? "";
  if (!email || !(await emailIsStaff(email))) return fail();
  const token = openSession({ email, name: profile?.name?.trim() || email, sub: profile?.sub ?? "" });
  return new Response(null, { status: 303, headers: { Location: "/", "Set-Cookie": sessionCookie(token) } });
}
