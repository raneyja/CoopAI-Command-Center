import { getAuth } from "@/lib/auth";
import { coopaiSignInOn } from "@/lib/signin-config";

function failed() {
  return new Response(null, { status: 303, headers: { Location: "/sign-in?error=1" } });
}

export async function POST(request: Request) {
  if (!coopaiSignInOn()) return failed();
  const auth = await getAuth();
  if (!auth) return failed();
  const form = await request.formData();
  const token = String(form.get("token") ?? "").trim();
  const next = safeNext(String(form.get("next") ?? "/"));
  if (!token) return failed();
  try {
    const response = await auth.api.magicLinkVerify({
      query: { token, callbackURL: next },
      headers: request.headers,
      asResponse: true,
    });
    return response;
  } catch {
    return failed();
  }
}

function safeNext(value: string) {
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}
