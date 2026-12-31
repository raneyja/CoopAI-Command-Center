import { getAuth } from "@/lib/auth";
import { safeReturnPath } from "@/lib/return-path";
import { coopaiSignInOn } from "@/lib/signin-config";

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const next = safeReturnPath(String(form?.get("next") ?? "/sign-in"));
  const dest = next === "/" ? "/sign-in" : next.startsWith("/sign-in") || next.startsWith("/invite/") ? next : `/sign-in?next=${encodeURIComponent(next)}`;
  if (!coopaiSignInOn()) return new Response(null, { status: 303, headers: { Location: "/" } });
  const auth = await getAuth();
  if (!auth) return new Response(null, { status: 303, headers: { Location: dest } });
  const response = await auth.api.signOut({
    headers: request.headers,
    asResponse: true,
  });
  const headers = new Headers(response.headers);
  headers.set("Location", dest.startsWith("/invite/") ? `/sign-in?next=${encodeURIComponent(dest)}` : dest);
  return new Response(null, { status: 303, headers });
}
