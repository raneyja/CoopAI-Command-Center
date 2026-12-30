import { NextResponse } from "next/server";
import { exchangeStaffLink, peekStaffLink } from "@/lib/staff";
import { coopaiSignInOn } from "@/lib/signin-config";

export async function POST(request: Request) {
  if (!coopaiSignInOn()) return NextResponse.json({ error: "refused" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { token?: string; peek?: boolean } | null;
  const token = String(body?.token ?? "");
  if (body?.peek) {
    const email = await peekStaffLink(token);
    if (!email) return NextResponse.json({ error: "ended" }, { status: 404 });
    return NextResponse.json({ email });
  }
  const opened = await exchangeStaffLink(token);
  if (!opened) return NextResponse.json({ error: "refused" }, { status: 401 });
  return NextResponse.json({ session: opened.session, staff: opened.staff });
}
