import { customerOrigin } from "./origin";

export function googleReady() {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim());
}

export async function requestStaffLink(email: string) {
  const origin = customerOrigin();
  if (!origin) return { unreachable: true };
  try {
    const response = await fetch(`${origin}/api/staff/link`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
      cache: "no-store",
    });
    return { unreachable: !response.ok && response.status >= 500, ok: response.ok };
  } catch {
    return { unreachable: true };
  }
}
