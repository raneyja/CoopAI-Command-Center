import { getAuth } from "@/lib/auth";
import { emailKey, isInvitedEmail, signInReady } from "@/lib/config";
import { takeRateLimit } from "@/lib/rate-limit";

function go(path: string) {
  return new Response(null, { status: 303, headers: { Location: path } });
}

export async function POST(request: Request) {
  if (!signInReady()) return go("/?error=1");

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const allowedIp = await takeRateLimit(`mail-ip:${ip}`, 8, 15 * 60 * 1000);
  if (!allowedIp) return go("/?sent=1");

  const form = await request.formData();
  const email = emailKey(String(form.get("email") ?? ""));
  if (!email) return go("/?sent=1");

  if (isInvitedEmail(email)) {
    const auth = await getAuth();
    if (auth) {
      try {
        await auth.api.signInMagicLink({
          body: { email, callbackURL: "/home" },
          headers: request.headers,
        });
      } catch {
        // Same reply either way.
      }
    }
  }

  return go("/?sent=1");
}
