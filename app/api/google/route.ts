import { getAuth } from "@/lib/auth";
import { coopaiSignInOn, googleReady } from "@/lib/signin-config";

function closed() {
  return new Response(null, { status: 303, headers: { Location: "/sign-in?error=1" } });
}

export async function POST(request: Request) {
  if (!coopaiSignInOn() || !googleReady()) return closed();
  const auth = await getAuth();
  if (!auth) return closed();
  const form = await request.formData();
  const next = safeNext(String(form.get("next") ?? "/"));
  const response = await auth.api.signInSocial({
    body: { provider: "google", callbackURL: next },
    headers: request.headers,
    asResponse: true,
  });
  const location = response.headers.get("location");
  if (location) {
    const headers = new Headers(response.headers);
    headers.delete("content-type");
    return new Response(null, { status: 303, headers });
  }
  const payload = (await response.json().catch(() => null)) as { url?: string } | null;
  if (payload?.url) {
    const headers = new Headers(response.headers);
    headers.set("Location", payload.url);
    headers.delete("content-type");
    return new Response(null, { status: 303, headers });
  }
  return closed();
}

function safeNext(value: string) {
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}
