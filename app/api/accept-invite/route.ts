import { getAuth } from "@/lib/auth";
import { openInviteSession } from "@/lib/invite-session";
import { takeRateLimit } from "@/lib/rate-limit";
import { personForVerifiedEmail } from "@/lib/signin-access";
import { coopaiSignInOn, dataStage } from "@/lib/signin-config";
import {
  bindCustomerSeat,
  confirmInviteRecord,
  confirmPendingInviteRecord,
  emailIsBrandNew,
  readInviteConfirm,
} from "@/lib/store";

function go(path: string) {
  return new Response(null, { status: 303, headers: { Location: path } });
}

export async function POST(request: Request) {
  const form = await request.formData();
  const token = String(form.get("token") ?? "").trim();
  const pending = String(form.get("pending") ?? "") === "1";
  const back = pending ? "/invite/pending" : token ? `/invite/${encodeURIComponent(token)}` : "/sign-in";
  if (!coopaiSignInOn()) return go(back);
  const allowed = await takeRateLimit(`invite-accept:${token || "pending"}`, 10, 15 * 60 * 1000);
  if (!allowed) return go(back);

  const signed = await personFromRequest(request.headers);
  if (signed) {
    const result = pending
      ? await confirmPendingInviteRecord(dataStage(), signed)
      : await confirmInviteRecord(dataStage(), signed, token);
    if (!result.ok) {
      const query = new URLSearchParams({ n: result.code });
      if (result.name) query.set("name", result.name);
      return go(`${back}?${query.toString()}`);
    }
    return go("/account?setup=1");
  }

  if (pending || !token) return go(`/sign-in?next=${encodeURIComponent("/invite/pending")}`);
  const invite = await readInviteConfirm(dataStage(), token);
  if (invite.status !== "open") return go(back);
  if (!(await emailIsBrandNew(dataStage(), invite.email))) {
    return go(`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`);
  }
  const accepted = await confirmInviteRecord(
    dataStage(),
    { sub: "", email: invite.email, name: invite.name },
    token,
  );
  if (!accepted.ok) {
    const query = new URLSearchParams({ n: accepted.code });
    if (accepted.name) query.set("name", accepted.name);
    return go(`${back}?${query.toString()}`);
  }
  const opened = await openInviteSession(invite.email, invite.name, request.headers, "/account?setup=1");
  if (!opened) return go("/sign-in");
  const sessionHeaders = new Headers(request.headers);
  const cookies = opened.headers.getSetCookie?.() ?? [];
  if (cookies.length > 0) sessionHeaders.set("cookie", cookies.map((item) => item.split(";")[0]).join("; "));
  const person = await personFromRequest(sessionHeaders, invite.email, invite.name);
  if (person) await bindCustomerSeat(dataStage(), person);
  return copyCookies(opened, "/account?setup=1");
}

async function personFromRequest(headers: Headers, email = "", name = "") {
  const auth = await getAuth();
  if (!auth) return null;
  const session = await auth.api.getSession({ headers });
  if (!session?.user?.email || session.user.emailVerified !== true) return null;
  const person = await personForVerifiedEmail(session.user.email);
  if (!person) return { sub: session.user.id, email: session.user.email, name: name || session.user.name || "" };
  return { sub: person.sub || session.user.id, email: person.email || email, name: person.name || name };
}

function copyCookies(from: Response, location: string) {
  const headers = new Headers();
  for (const cookie of from.headers.getSetCookie?.() ?? []) headers.append("set-cookie", cookie);
  headers.set("Location", location);
  return new Response(null, { status: 303, headers });
}
