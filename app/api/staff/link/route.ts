import { NextResponse } from "next/server";
import { requestStaffLink } from "@/lib/staff";
import { coopaiSignInOn } from "@/lib/signin-config";

export async function POST(request: Request) {
  if (!coopaiSignInOn()) return NextResponse.json({ error: "refused" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { email?: string } | null;
  await requestStaffLink(String(body?.email ?? ""));
  return NextResponse.json({ ok: true });
}
