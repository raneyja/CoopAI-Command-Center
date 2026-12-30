import { accountFields, doorAllows } from "@/lib/door";

export async function GET(request: Request) {
  const provided = request.headers.get("x-coopai-test-key");
  const allowed = await doorAllows(provided);
  if (!allowed) return Response.json({ error: "refused" }, { status: 401 });
  return Response.json(accountFields());
}
