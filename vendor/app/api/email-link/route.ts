import { emailIsStaff } from "@/lib/door-client";
import { sendStaffLink, vendorOrigin } from "@/lib/mail";
import { issueSignInLink } from "@/lib/session";

function go(path: string) {
  return new Response(null, { status: 303, headers: { Location: path } });
}

export async function POST(request: Request) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const sent = "/sign-in?sent=1";
  if (!email || !(await emailIsStaff(email))) return go(sent);
  const token = issueSignInLink(email);
  await sendStaffLink(email, `${vendorOrigin()}/sign-in/confirm?token=${encodeURIComponent(token)}`);
  return go(sent);
}
