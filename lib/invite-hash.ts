import { createHash, timingSafeEqual } from "node:crypto";

export function hashInviteToken(token: string) {
  return `h:${createHash("sha256").update(token).digest("hex")}`;
}

export function inviteTokenMatches(stored: string | undefined, presented: string) {
  if (!stored || !presented) return false;
  if (stored.startsWith("h:")) {
    const hashed = hashInviteToken(presented);
    const left = Buffer.from(stored);
    const right = Buffer.from(hashed);
    return left.length === right.length && timingSafeEqual(left, right);
  }
  return stored === presented;
}

export function inviteTokenFromLink(link: string) {
  try {
    const url = new URL(link);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] !== "invite" || !parts[1] || parts[1] === "pending") return "";
    return parts[1] ?? "";
  } catch {
    return "";
  }
}
