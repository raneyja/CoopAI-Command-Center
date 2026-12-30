import { NextResponse } from "next/server";
import { readStaffAssertion, vendorKey, vendorKeyMatches } from "@/lib/door";
import { appPublicOrigin } from "@/lib/origin";
import { coopaiSignInOn, dataStage } from "@/lib/signin-config";
import {
  doorAddTeammate,
  doorAssignProjects,
  doorChangeAccess,
  doorChangeRole,
  doorCreateCustomer,
  doorCustomer,
  doorCustomers,
  doorInvite,
  doorRemoveTeammate,
  doorResendInvite,
  doorRevokeInvite,
  doorSaveSubscription,
  doorSearch,
  doorStaffOnTeam,
  doorTeam,
} from "@/lib/store";
import type { Person } from "@/lib/types";

export async function POST(request: Request) {
  if (!coopaiSignInOn() || !vendorKey()) return refused(404);
  const key = request.headers.get("x-coopai-key") ?? "";
  if (!vendorKeyMatches(key)) return refused(401);
  const staffClaim = readStaffAssertion(vendorKey(), request.headers.get("x-coopai-staff") ?? "");
  if (!staffClaim) return refused(401);
  const stage = dataStage();
  if (!(await doorStaffOnTeam(stage, staffClaim.email))) return refused(403);
  const staff: Person = { sub: staffClaim.sub, email: staffClaim.email, name: staffClaim.name || staffClaim.email };

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const ask = String(body?.ask ?? "");
  if (ask === "staff") return NextResponse.json({ staff: { email: staff.email, name: staff.name } });
  if (ask === "customers") return NextResponse.json({ customers: await doorCustomers(stage) });
  if (ask === "customer") {
    const customer = await doorCustomer(stage, String(body?.id ?? ""));
    if (!customer) return NextResponse.json({ error: "missing" }, { status: 404 });
    return NextResponse.json({ customer });
  }
  if (ask === "search") return NextResponse.json({ hits: await doorSearch(stage, String(body?.query ?? "")) });
  if (ask === "team") {
    const team = await doorTeam(stage, staff);
    if (!team) return refused(403);
    return NextResponse.json(team);
  }

  const origin = appPublicOrigin();
  const id = String(body?.id ?? "");
  if (ask === "create-customer") return answer(await doorCreateCustomer(stage, staff, String(body?.name ?? "")));
  if (ask === "save-subscription") {
    return answer(
      await doorSaveSubscription(stage, staff, id, {
        startDate: String(body?.startDate ?? ""),
        endDate: String(body?.endDate ?? ""),
        seats: String(body?.seats ?? ""),
        status: String(body?.status ?? ""),
      }),
    );
  }
  if (ask === "invite") {
    return answer(
      await doorInvite(
        stage,
        staff,
        id,
        { name: String(body?.name ?? ""), email: String(body?.email ?? ""), role: String(body?.role ?? "") },
        origin,
      ),
    );
  }
  if (ask === "resend-invite") return answer(await doorResendInvite(stage, staff, id, String(body?.inviteId ?? ""), origin));
  if (ask === "revoke-invite") return answer(await doorRevokeInvite(stage, staff, id, String(body?.inviteId ?? "")));
  if (ask === "change-role") return answer(await doorChangeRole(stage, staff, id, String(body?.email ?? ""), String(body?.role ?? "")));
  if (ask === "assign-projects") {
    const projectIds = Array.isArray(body?.projectIds) ? body.projectIds.map((item) => String(item)) : [];
    return answer(await doorAssignProjects(stage, staff, id, String(body?.email ?? ""), projectIds));
  }
  if (ask === "suspend" || ask === "restore" || ask === "revoke") {
    return answer(await doorChangeAccess(stage, staff, id, String(body?.email ?? ""), ask));
  }
  if (ask === "add-teammate") {
    return answer(await doorAddTeammate(stage, staff, { name: String(body?.name ?? ""), email: String(body?.email ?? "") }));
  }
  if (ask === "remove-teammate") return answer(await doorRemoveTeammate(stage, staff, String(body?.email ?? "")));
  return NextResponse.json({ error: "refused" }, { status: 400 });
}

function answer(result: { ok: boolean; code?: string; sent?: boolean; id?: string }) {
  if (!result.ok) return NextResponse.json({ ok: false, code: result.code ?? "refused" }, { status: 409 });
  return NextResponse.json({ ok: true, sent: result.sent, id: result.id });
}

function refused(status: number) {
  return NextResponse.json({ error: "refused" }, { status });
}
