import { NextResponse } from "next/server";
import { readStaffAssertion, vendorKey, vendorKeyMatches } from "@/lib/door";
import { coopaiSignInOn, dataStage } from "@/lib/signin-config";
import { doorCustomer, doorCustomers, doorSearch, doorStaffOnTeam } from "@/lib/store";

export async function POST(request: Request) {
  if (!coopaiSignInOn() || !vendorKey()) return refused(404);
  const key = request.headers.get("x-coopai-key") ?? "";
  if (!vendorKeyMatches(key)) return refused(401);
  const staff = readStaffAssertion(vendorKey(), request.headers.get("x-coopai-staff") ?? "");
  if (!staff) return refused(401);
  const stage = dataStage();
  if (!(await doorStaffOnTeam(stage, staff.email))) return refused(403);

  const body = (await request.json().catch(() => null)) as { ask?: string; id?: string; query?: string } | null;
  const ask = body?.ask ?? "";
  if (ask === "staff") return NextResponse.json({ staff: { email: staff.email, name: staff.name } });
  if (ask === "customers") return NextResponse.json({ customers: await doorCustomers(stage) });
  if (ask === "customer") {
    const customer = await doorCustomer(stage, String(body?.id ?? ""));
    if (!customer) return NextResponse.json({ error: "missing" }, { status: 404 });
    return NextResponse.json({ customer });
  }
  if (ask === "search") return NextResponse.json({ hits: await doorSearch(stage, String(body?.query ?? "")) });
  return NextResponse.json({ error: "refused" }, { status: 400 });
}

function refused(status: number) {
  return NextResponse.json({ error: "refused" }, { status });
}
