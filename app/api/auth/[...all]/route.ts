import { getAuth } from "@/lib/auth";
import { coopaiSignInOn } from "@/lib/signin-config";

const ALLOW = new Set(["/api/auth/callback/google"]);

async function handle(request: Request) {
  if (!coopaiSignInOn()) return Response.json({ error: "closed" }, { status: 503 });
  const path = normalizedPath(request.url);
  if (!ALLOW.has(path) || request.method !== "GET") {
    return Response.json({ error: "closed" }, { status: 404 });
  }
  const auth = await getAuth();
  if (!auth) return Response.json({ error: "closed" }, { status: 503 });
  return auth.handler(request);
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
