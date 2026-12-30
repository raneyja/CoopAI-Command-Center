import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { writeAllowed } from "./lib/fetch-site";

const WRITE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function middleware(request: NextRequest) {
  if (process.env.COOPAI_SIGNIN?.trim().toLowerCase() !== "on") return NextResponse.next();
  if (request.nextUrl.pathname === "/api/door") return NextResponse.next();
  if (!WRITE.has(request.method)) return NextResponse.next();
  if (writeAllowed(request)) return NextResponse.next();
  return NextResponse.json({ error: "refused" }, { status: 403 });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
