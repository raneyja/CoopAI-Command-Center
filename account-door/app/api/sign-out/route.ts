import { getAuth } from "@/lib/auth";

export async function POST(request: Request) {
  const auth = await getAuth();
  if (!auth) return new Response(null, { status: 303, headers: { Location: "/" } });
  const response = await auth.api.signOut({
    headers: request.headers,
    asResponse: true,
  });
  const headers = new Headers(response.headers);
  headers.set("Location", "/");
  return new Response(null, { status: 303, headers });
}
