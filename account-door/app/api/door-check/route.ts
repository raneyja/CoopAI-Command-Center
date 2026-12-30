import { fixedOrigin } from "@/lib/config";
import { doorKey } from "@/lib/runtime-keys";
import { takeRateLimit } from "@/lib/rate-limit";
import { INVENTED_ACCOUNT } from "@/lib/invented";

function passFields(body: unknown) {
  if (!body || typeof body !== "object") return false;
  const value = body as Record<string, unknown>;
  const keys = Object.keys(value).sort();
  return (
    keys.join(",") === "customer,person,project" &&
    value.customer === INVENTED_ACCOUNT.customer &&
    value.project === INVENTED_ACCOUNT.project &&
    value.person === INVENTED_ACCOUNT.person
  );
}

async function callDoor(origin: string, headers: Record<string, string>) {
  const response = await fetch(`${origin}/api/door`, {
    method: "GET",
    headers,
    redirect: "manual",
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

export async function GET(request: Request) {
  const origin = fixedOrigin();
  if (!origin) return Response.json({ error: "closed" }, { status: 503 });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const allowed = await takeRateLimit(`door-check:${ip}`, 10, 60 * 1000);
  if (!allowed) return Response.json({ error: "slow down" }, { status: 429 });

  let key = "";
  try {
    key = await doorKey();
  } catch {
    return Response.json({ right: "fail", wrong: "fail", missing: "fail", session: "fail" });
  }

  const right = await callDoor(origin, { "x-coopai-test-key": key });
  const wrong = await callDoor(origin, { "x-coopai-test-key": "wrong-key" });
  const missing = await callDoor(origin, {});
  const session = await callDoor(origin, { cookie: "better-auth.session_token=customer-session" });

  return Response.json({
    right: right.status === 200 && passFields(right.body) ? "pass" : "fail",
    wrong: wrong.status === 401 ? "pass" : "fail",
    missing: missing.status === 401 ? "pass" : "fail",
    session: session.status === 401 ? "pass" : "fail",
  });
}
