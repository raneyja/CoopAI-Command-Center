import { NextResponse } from "next/server";
import { staffFromSession } from "@/lib/staff";
import { coopaiSignInOn } from "@/lib/signin-config";

export async function POST(request: Request) {
  if (!coopaiSignInOn()) return NextResponse.json({ error: "refused" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { session?: string } | null;
  const staff = await staffFromSession(String(body?.session ?? request.headers.get("x-coopai-staff-session") ?? ""));
  if (!staff) return NextResponse.json({ error: "refused" }, { status: 401 });
  return NextResponse.json({ staff });
}
