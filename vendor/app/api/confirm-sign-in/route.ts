import { emailIsStaff } from "@/lib/door-client";
import { openSession, sessionCookie, takeSignInLink } from "@/lib/session";

export async function POST(request: Request) {
  const form = await request.formData();
  const email = takeSignInLink(String(form.get("token") ?? ""));
  if (!email || !(await emailIsStaff(email))) {
    return new Response(null, { status: 303, headers: { Location: "/sign-in?error=1" } });
  }
  const token = openSession({ email, name: email, sub: "" });
  return new Response(null, { status: 303, headers: { Location: "/", "Set-Cookie": sessionCookie(token) } });
}
