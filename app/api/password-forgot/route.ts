import { getAuth } from "@/lib/auth";
import { emailKey } from "@/lib/members";
import { takeRateLimit } from "@/lib/rate-limit";
import { emailMaySignIn } from "@/lib/signin-access";
import { coopaiSignInOn } from "@/lib/signin-config";

function go(path: string) {
  return new Response(null, { status: 303, headers: { Location: path } });
}

export async function POST(request: Request) {
  const sent = "/sign-in/forgot?sent=1";
  if (!coopaiSignInOn()) return go("/sign-in?error=1");
  const form = await request.formData();
  const email = emailKey(String(form.get("email") ?? ""));
  if (!email) return go(sent);
  const allowedEmail = await takeRateLimit(`mail:${email}`, 5, 15 * 60 * 1000);
  if (!allowedEmail) return go(sent);
  if (await emailMaySignIn(email)) {
    const allowedSend = await takeRateLimit("mail-send:all", 80, 15 * 60 * 1000);
    if (!allowedSend) return go(sent);
    const auth = await getAuth();
    if (auth) {
      try {
        await auth.api.requestPasswordReset({
          body: { email, redirectTo: "/sign-in/reset" },
          headers: request.headers,
        });
      } catch {
        // Same reply either way.
      }
    }
  }
  return go(sent);
}
