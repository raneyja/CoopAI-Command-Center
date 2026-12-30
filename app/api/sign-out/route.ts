import { getAuth } from "@/lib/auth";
import { coopaiSignInOn } from "@/lib/signin-config";

export async function POST(request: Request) {
  if (!coopaiSignInOn()) return new Response(null, { status: 303, headers: { Location: "/" } });
  const auth = await getAuth();
  if (!auth) return new Response(null, { status: 303, headers: { Location: "/sign-in" } });
  const response = await auth.api.signOut({
    headers: request.headers,
    asResponse: true,
  });
  const headers = new Headers(response.headers);
  headers.set("Location", "/sign-in");
  return new Response(null, { status: 303, headers });
}
