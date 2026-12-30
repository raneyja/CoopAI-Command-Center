import { currentSession } from "@/lib/session";
import { sql } from "@/lib/db";

export async function POST(request: Request) {
  const session = await currentSession();
  if (!session) return new Response(null, { status: 303, headers: { Location: "/" } });
  const form = await request.formData();
  const note = String(form.get("note") ?? "").slice(0, 200);
  await sql(
    `insert into saved_note (id, body, saved_at) values (1, $1, now())
     on conflict (id) do update set body = excluded.body, saved_at = now()`,
    [note],
  );
  return new Response(null, { status: 303, headers: { Location: "/home" } });
}
