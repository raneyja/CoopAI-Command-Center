import { getAuth } from "@/lib/auth";
import { signInReady } from "@/lib/config";

function failed() {
  return new Response(null, { status: 303, headers: { Location: "/?error=1" } });
}

export async function POST(request: Request) {
  if (!signInReady()) return failed();
  const auth = await getAuth();
  if (!auth) return failed();
  const form = await request.formData();
  const token = String(form.get("token") ?? "").trim();
  if (!token) return failed();
  try {
    const response = await auth.api.magicLinkVerify({
      query: { token, callbackURL: "/home" },
      headers: request.headers,
      asResponse: true,
    });
    return response;
  } catch {
    return failed();
  }
}
