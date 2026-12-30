import { NextResponse } from "next/server";
import { closeStaffSession } from "@/lib/staff";
import { coopaiSignInOn } from "@/lib/signin-config";

export async function POST(request: Request) {
  if (!coopaiSignInOn()) return NextResponse.json({ error: "refused" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { session?: string } | null;
  await closeStaffSession(String(body?.session ?? request.headers.get("x-coopai-staff-session") ?? ""));
  return NextResponse.json({ ok: true });
}
