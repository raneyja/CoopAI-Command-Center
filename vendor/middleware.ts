import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { vendorOrigin } from "./lib/origin";

const WRITE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function middleware(request: NextRequest) {
  if (!WRITE.has(request.method)) return NextResponse.next();
  if (writeAllowed(request)) return NextResponse.next();
  return NextResponse.json({ error: "refused" }, { status: 403 });
}

function writeAllowed(request: NextRequest) {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return true;
  if (site) return false;
  const origin = request.headers.get("origin");
  return origin === vendorOrigin();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
