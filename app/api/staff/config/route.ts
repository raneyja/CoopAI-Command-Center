import { NextResponse } from "next/server";
import { coopaiSignInOn, googleReady } from "@/lib/signin-config";

export async function POST() {
  if (!coopaiSignInOn()) return NextResponse.json({ error: "refused" }, { status: 404 });
  return NextResponse.json({
    google: googleReady(),
    googleClientId: googleReady() ? process.env.GOOGLE_CLIENT_ID!.trim() : "",
  });
}
