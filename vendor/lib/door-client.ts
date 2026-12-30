import { customerOrigin } from "./origin";

export async function askCustomer(path: string, body: Record<string, unknown>, session = "") {
  const origin = customerOrigin();
  if (!origin) return { unreachable: true as const };
  try {
    const response = await fetch(`${origin}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(session ? { "x-coopai-staff-session": session } : {}),
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => null);
    return { unreachable: false as const, ok: response.ok, status: response.status, payload };
  } catch {
    return { unreachable: true as const };
  }
}

export async function askDoor(session: string, body: Record<string, unknown>) {
  const result = await askCustomer("/api/door", body, session);
  if (result.unreachable) return { unreachable: true as const };
  if (!result.ok) return result.payload && typeof result.payload === "object" ? result.payload : null;
  return result.payload;
}

export async function actDoor(
  session: string,
  body: Record<string, unknown>,
): Promise<{ ok: true; sent?: boolean; id?: string } | { ok: false; code: string }> {
  const result = (await askDoor(session, body)) as
    | { ok?: boolean; sent?: boolean; id?: string; code?: string; unreachable?: boolean }
    | null;
  if (result && "unreachable" in result && result.unreachable) return { ok: false, code: "unreachable" };
  if (!result || result.ok !== true) return { ok: false, code: result?.code || "refused" };
  if (result.sent === false) return { ok: false, code: "invite-saved" };
  return { ok: true, sent: result.sent, id: result.id };
}
