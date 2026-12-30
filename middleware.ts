import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { writeAllowed } from "./lib/fetch-site";
import { coopaiSignInOn } from "./lib/signin-config";

const WRITE = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const OPEN = new Set([
  "/api/door",
  "/api/staff/link",
  "/api/staff/exchange",
  "/api/staff/google",
  "/api/staff/me",
  "/api/staff/sign-out",
  "/api/staff/config",
]);

export function middleware(request: NextRequest) {
  if (!coopaiSignInOn()) return NextResponse.next();
  if (OPEN.has(request.nextUrl.pathname)) return NextResponse.next();
  if (!WRITE.has(request.method)) return NextResponse.next();
  if (writeAllowed(request)) return NextResponse.next();
  return NextResponse.json({ error: "refused" }, { status: 403 });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
