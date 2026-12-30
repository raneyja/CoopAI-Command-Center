import { googleReady, vendorOrigin } from "@/lib/mail";

export async function POST() {
  if (!googleReady()) return new Response(null, { status: 303, headers: { Location: "/sign-in?error=1" } });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!.trim());
  url.searchParams.set("redirect_uri", `${vendorOrigin()}/api/google/callback`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("prompt", "select_account");
  return new Response(null, { status: 303, headers: { Location: url.toString() } });
}
