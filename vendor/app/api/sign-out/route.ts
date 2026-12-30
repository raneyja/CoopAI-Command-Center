import { cookies } from "next/headers";
import { askCustomer } from "@/lib/door-client";
import { clearSessionCookie, staffCookieName } from "@/lib/session";

export async function POST() {
  const jar = await cookies();
  const token = jar.get(staffCookieName())?.value ?? "";
  if (token) await askCustomer("/api/staff/sign-out", { session: token }, token);
  return new Response(null, { status: 303, headers: { Location: "/sign-in", "Set-Cookie": clearSessionCookie() } });
}
