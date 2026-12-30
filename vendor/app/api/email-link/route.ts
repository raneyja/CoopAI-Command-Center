import { requestStaffLink } from "@/lib/mail";

function go(path: string) {
  return new Response(null, { status: 303, headers: { Location: path } });
}

export async function POST(request: Request) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const sent = "/sign-in?sent=1";
  if (!email) return go(sent);
  const result = await requestStaffLink(email);
  if (result.unreachable) return go("/sign-in?error=reach");
  return go(sent);
}
