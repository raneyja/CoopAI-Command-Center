import { cookies } from "next/headers";
import { askCustomer } from "@/lib/door-client";
import { cookieSecure } from "@/lib/origin";
import { sessionCookie } from "@/lib/session";

function fail(reason = "1") {
  return new Response(null, { status: 303, headers: { Location: `/sign-in?error=${reason}` } });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const jar = await cookies();
  const expectedState = jar.get("coopai-staff-state")?.value ?? "";
  const clearState = `coopai-staff-state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${cookieSecure() ? "; Secure" : ""}`;
  if (!code || !state || !expectedState || state !== expectedState) {
    const response = fail();
    response.headers.append("Set-Cookie", clearState);
    return response;
  }
  const result = await askCustomer("/api/staff/google", { code, state, expectedState });
  if (result.unreachable) {
    const response = fail("reach");
    response.headers.append("Set-Cookie", clearState);
    return response;
  }
  const payload = result.payload as { session?: string } | null;
  if (!result.ok || !payload?.session) {
    const response = fail();
    response.headers.append("Set-Cookie", clearState);
    return response;
  }
  return new Response(null, {
    status: 303,
    headers: [
      ["Location", "/"],
      ["Set-Cookie", sessionCookie(payload.session)],
      ["Set-Cookie", clearState],
    ],
  });
}
