import { createHmac } from "node:crypto";

export type StaffClaim = { email: string; sub: string; name: string; exp: number };

export function vendorKey() {
  return process.env.COOPAI_VENDOR_KEY?.trim() ?? "";
}

export function customerOrigin() {
  return process.env.COOPAI_CUSTOMER_ORIGIN?.trim().replace(/\/$/, "") ?? "";
}

export function signStaffAssertion(key: string, claim: StaffClaim) {
  const body = Buffer.from(JSON.stringify(claim), "utf8").toString("base64url");
  const sig = createHmac("sha256", key).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export async function askDoor(staff: { email: string; sub: string; name: string }, body: Record<string, string>) {
  const key = vendorKey();
  const origin = customerOrigin();
  if (!key || !origin) return null;
  const assertion = signStaffAssertion(key, {
    email: staff.email,
    sub: staff.sub,
    name: staff.name,
    exp: Math.floor(Date.now() / 1000) + 120,
  });
  const response = await fetch(`${origin}/api/door`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-coopai-key": key,
      "x-coopai-staff": assertion,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) return null;
  return response.json();
}

export async function emailIsStaff(email: string) {
  const result = await askDoor({ email, sub: "", name: "" }, { ask: "staff" });
  return Boolean(result?.staff?.email);
}
