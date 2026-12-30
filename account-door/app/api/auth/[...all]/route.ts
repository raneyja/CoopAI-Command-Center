import { getAuth } from "@/lib/auth";
import { signInReady } from "@/lib/config";

async function handle(request: Request) {
  if (!signInReady()) {
    return Response.json({ error: "closed" }, { status: 503 });
  }
  const auth = await getAuth();
  if (!auth) return Response.json({ error: "closed" }, { status: 503 });
  return auth.handler(request);
}

export const GET = handle;
export const POST = handle;
