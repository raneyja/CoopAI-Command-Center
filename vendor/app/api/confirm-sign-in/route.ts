import { askCustomer } from "@/lib/door-client";
import { sessionCookie } from "@/lib/session";

export async function POST(request: Request) {
  const form = await request.formData();
  const token = String(form.get("token") ?? "");
  const result = await askCustomer("/api/staff/exchange", { token });
  if (result.unreachable) {
    return new Response(null, { status: 303, headers: { Location: "/sign-in?error=reach" } });
  }
  const payload = result.payload as { session?: string } | null;
  if (!result.ok || !payload?.session) {
    return new Response(null, { status: 303, headers: { Location: "/sign-in?error=1" } });
  }
  return new Response(null, { status: 303, headers: { Location: "/", "Set-Cookie": sessionCookie(payload.session) } });
}
