import { getAuth } from "@/lib/auth";
import { takeRateLimit } from "@/lib/rate-limit";
import { coopaiSignInOn } from "@/lib/signin-config";

function failed() {
  return new Response(null, { status: 303, headers: { Location: "/sign-in/reset?error=1" } });
}

export async function POST(request: Request) {
  if (!coopaiSignInOn()) return failed();
  const auth = await getAuth();
  if (!auth) return failed();
  const form = await request.formData();
  const token = String(form.get("token") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!token || password.length < 10) return failed();
  const allowed = await takeRateLimit(`password-reset:${token}`, 8, 15 * 60 * 1000);
  if (!allowed) return failed();
  try {
    await auth.api.resetPassword({
      body: { token, newPassword: password },
      headers: request.headers,
    });
    return new Response(null, { status: 303, headers: { Location: "/sign-in?reset=1" } });
  } catch {
    return failed();
  }
}
