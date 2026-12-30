import { cookies } from "next/headers";
import { clearSessionCookie, closeSession, staffCookieName } from "@/lib/session";

export async function POST() {
  const jar = await cookies();
  const token = jar.get(staffCookieName())?.value ?? "";
  if (token) closeSession(token);
  return new Response(null, { status: 303, headers: { Location: "/sign-in", "Set-Cookie": clearSessionCookie() } });
}
