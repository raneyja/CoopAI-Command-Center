import { getAuth } from "@/lib/auth";
import { afterSignInPath } from "@/lib/after-sign-in";
import { safeReturnPath } from "@/lib/return-path";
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
  const next = safeReturnPath(String(form.get("next") ?? "/"));
  if (!token) return failed();
  try {
    const response = await auth.api.magicLinkVerify({
      query: { token, callbackURL: next },
      headers: request.headers,
      asResponse: true,
    });
    const session = await auth.api.getSession({ headers: cookieHeaders(response, request.headers) });
    const email = session?.user?.email ?? "";
    const dest = email ? await afterSignInPath(email, next) : next;
    const headers = new Headers(response.headers);
    headers.set("Location", dest);
    return new Response(null, { status: 303, headers });
  } catch {
    return failed();
  }
}

function cookieHeaders(response: Response, incoming: Headers) {
  const headers = new Headers(incoming);
  const cookies = response.headers.getSetCookie?.() ?? [];
  if (cookies.length > 0) headers.set("cookie", cookies.map((item) => item.split(";")[0]).join("; "));
  return headers;
}
