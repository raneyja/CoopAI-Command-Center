import { sql } from "./db";

export async function takeRateLimit(key: string, max: number, windowMs: number) {
  await sql(
    `create table if not exists rate_limit (
      key text primary key,
      count integer not null,
      reset_at timestamptz not null
    )`,
  );
  const now = Date.now();
  const rows = await sql<{ count: number; reset_at: Date | string }>("select count, reset_at from rate_limit where key = $1", [key]);
  const current = rows[0];
  const resetAt = current ? new Date(current.reset_at).getTime() : 0;
  if (!current || resetAt <= now) {
    await sql(
      `insert into rate_limit (key, count, reset_at) values ($1, 1, $2)
       on conflict (key) do update set count = 1, reset_at = excluded.reset_at`,
      [key, new Date(now + windowMs).toISOString()],
    );
    return true;
  }
  if (current.count >= max) return false;
  await sql("update rate_limit set count = count + 1 where key = $1", [key]);
  return true;
}
