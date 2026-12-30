import { NextResponse } from "next/server";
import { finishStaffGoogle } from "@/lib/staff";
import { coopaiSignInOn, googleReady } from "@/lib/signin-config";

export async function POST(request: Request) {
  if (!coopaiSignInOn() || !googleReady()) return NextResponse.json({ error: "refused" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { code?: string; state?: string; expectedState?: string } | null;
  const opened = await finishStaffGoogle({
    code: String(body?.code ?? ""),
    state: String(body?.state ?? ""),
    expectedState: String(body?.expectedState ?? ""),
  });
  if (!opened) return NextResponse.json({ error: "refused" }, { status: 401 });
  return NextResponse.json({ session: opened.session, staff: opened.staff });
}
