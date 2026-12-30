import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type StaffClaim = {
  email: string;
  sub: string;
  name: string;
  exp: number;
};

const STAFF_LIFE_MS = 5 * 60 * 1000;

export function vendorKey() {
  return process.env.COOPAI_VENDOR_KEY?.trim() ?? "";
}

export function vendorKeyMatches(given: string) {
  const key = vendorKey();
  if (!key || !given) return false;
  const left = createHash("sha256").update(given).digest();
  const right = createHash("sha256").update(key).digest();
  return timingSafeEqual(left, right);
}

export function signStaffAssertion(key: string, claim: StaffClaim) {
  const body = Buffer.from(JSON.stringify(claim), "utf8").toString("base64url");
  const sig = createHmac("sha256", key).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function readStaffAssertion(key: string, token: string, now = Date.now()): StaffClaim | null {
  if (!key || !token) return null;
  const cut = token.indexOf(".");
  if (cut <= 0 || cut === token.length - 1) return null;
  const body = token.slice(0, cut);
  const sig = token.slice(cut + 1);
  const expected = createHmac("sha256", key).update(body).digest();
  let given: Buffer;
  try {
    given = Buffer.from(sig, "base64url");
  } catch {
    return null;
  }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const claim = parsed as Partial<StaffClaim>;
  const email = typeof claim.email === "string" ? claim.email.trim() : "";
  const exp = typeof claim.exp === "number" ? claim.exp : NaN;
  if (!email || !Number.isFinite(exp)) return null;
  const expires = exp * 1000;
  if (expires <= now || expires > now + STAFF_LIFE_MS) return null;
  return {
    email,
    sub: typeof claim.sub === "string" ? claim.sub : "",
    name: typeof claim.name === "string" ? claim.name : "",
    exp,
  };
}

export function doorLogWhat(action: string, what: string) {
  if (action === "file-import" || what.startsWith("Imported ")) return "Imported a file";
  if (action === "mapping-change" || what.startsWith("Changed the mapping")) return "Changed a mapping";
  return what;
}
