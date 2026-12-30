import { getAuth } from "@/lib/auth";
import { coopaiSignInOn } from "@/lib/signin-config";

async function handle(request: Request) {
  if (!coopaiSignInOn()) return Response.json({ error: "closed" }, { status: 503 });
  const path = new URL(request.url).pathname;
  if (request.method === "GET" && path.endsWith("/magic-link/verify")) {
    return Response.json({ error: "closed" }, { status: 405 });
  }
  const auth = await getAuth();
  if (!auth) return Response.json({ error: "closed" }, { status: 503 });
  return auth.handler(request);
}

export const GET = handle;
export const POST = handle;
