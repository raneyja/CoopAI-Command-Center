import { getAuth } from "@/lib/auth";
import { afterSignInPath } from "@/lib/after-sign-in";
import { emailKey } from "@/lib/members";
import { takeRateLimit } from "@/lib/rate-limit";
import { safeReturnPath } from "@/lib/return-path";
import { emailMaySignIn } from "@/lib/signin-access";
import { coopaiSignInOn } from "@/lib/signin-config";

function failed(next: string) {
  return new Response(null, { status: 303, headers: { Location: `/sign-in?error=1&next=${encodeURIComponent(next)}` } });
}

export async function POST(request: Request) {
  const form = await request.formData();
  const next = safeReturnPath(String(form.get("next") ?? "/"));
  if (!coopaiSignInOn()) return failed(next);
  const email = emailKey(String(form.get("email") ?? ""));
  const password = String(form.get("password") ?? "");
  if (!email || !password) return failed(next);
  const allowedEmail = await takeRateLimit(`password:${email}`, 8, 15 * 60 * 1000);
  const allowedAll = await takeRateLimit("password-send:all", 80, 15 * 60 * 1000);
  if (!allowedEmail || !allowedAll) return failed(next);
  if (!(await emailMaySignIn(email))) return failed(next);
  const auth = await getAuth();
  if (!auth) return failed(next);
  try {
    const response = await auth.api.signInEmail({
      body: { email, password, callbackURL: next },
      headers: request.headers,
      asResponse: true,
    });
    if (response.status >= 400) return failed(next);
    const dest = await afterSignInPath(email, next);
    const headers = new Headers(response.headers);
    headers.set("Location", dest);
    headers.delete("content-type");
    return new Response(null, { status: 303, headers });
  } catch {
    return failed(next);
  }
}
