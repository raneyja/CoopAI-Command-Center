import { cookies } from "next/headers";
import { askCustomer } from "./door-client";
import { cookieSecure } from "./origin";

export type StaffSession = { email: string; name: string; sub: string; token: string };

const COOKIE = "coopai-staff";

export function sessionCookie(token: string) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${cookieSecure() ? "; Secure" : ""}`;
}

export function clearSessionCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${cookieSecure() ? "; Secure" : ""}`;
}

export function staffCookieName() {
  return COOKIE;
}

export async function currentStaff(): Promise<StaffSession | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value ?? "";
  if (!token) return null;
  const result = await askCustomer("/api/staff/me", { session: token }, token);
  if (result.unreachable) return { email: "", name: "", sub: "", token };
  const staff = result.payload && typeof result.payload === "object" ? (result.payload as { staff?: StaffSession }).staff : null;
  if (!result.ok || !staff?.email) return null;
  return { email: staff.email, name: staff.name, sub: staff.sub, token };
}

export async function staffReachable() {
  const staff = await currentStaff();
  if (!staff) return { staff: null, unreachable: false };
  if (!staff.email) return { staff: null, unreachable: true };
  return { staff, unreachable: false };
}
