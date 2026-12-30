import { getAuth } from "@/lib/auth";
import { coopaiSignInOn } from "@/lib/signin-config";

async function handle(request: Request) {
  if (!coopaiSignInOn()) return Response.json({ error: "closed" }, { status: 503 });
  if (isMagicLinkSignIn(request)) return Response.json({ error: "closed" }, { status: 404 });
  const path = new URL(request.url).pathname;
  if (request.method === "GET" && path.endsWith("/magic-link/verify")) {
    return Response.json({ error: "closed" }, { status: 405 });
  }
  const auth = await getAuth();
  if (!auth) return Response.json({ error: "closed" }, { status: 503 });
  return auth.handler(request);
}

function isMagicLinkSignIn(request: Request) {
  return normalizedPath(request.url) === "/api/auth/sign-in/magic-link";
}

function normalizedPath(value: string) {
  let path = new URL(value).pathname;
  for (let i = 0; i < 4; i += 1) {
    let next = path;
    try {
      next = decodeURIComponent(path);
    } catch {
      break;
    }
    if (next === path) break;
    path = next;
  }
  return path.replace(/\/+$/, "").toLowerCase();
}

export const GET = handle;
export const POST = handle;
