import { getAuth, userHasPassword } from "@/lib/auth";
import { coopaiSignInOn } from "@/lib/signin-config";
import { safeReturnPath } from "@/lib/return-path";

function failed(next: string) {
  return new Response(null, { status: 303, headers: { Location: `${next}${next.includes("?") ? "&" : "?"}error=1` } });
}

export async function POST(request: Request) {
  const form = await request.formData();
  const next = safeReturnPath(String(form.get("next") ?? "/account"));
  if (!coopaiSignInOn()) return failed(next);
  const auth = await getAuth();
  if (!auth) return failed(next);
  const session = await auth.api.getSession({ headers: request.headers });
  const email = session?.user?.email ?? "";
  if (!email || session?.user?.emailVerified !== true) return new Response(null, { status: 303, headers: { Location: "/sign-in" } });
  const password = String(form.get("password") ?? "");
  const current = String(form.get("current") ?? "");
  if (password.length < 10) return failed(next);
  try {
    if (await userHasPassword(email)) {
      if (!current) return failed(next);
      await auth.api.changePassword({
        body: { currentPassword: current, newPassword: password, revokeOtherSessions: true },
        headers: request.headers,
      });
    } else {
      await auth.api.setPassword({
        body: { newPassword: password },
        headers: request.headers,
      });
    }
    return new Response(null, { status: 303, headers: { Location: next === "/account" ? "/account?saved=1" : next } });
  } catch {
    return failed(next);
  }
}
