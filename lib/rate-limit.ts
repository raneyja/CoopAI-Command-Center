import { sql } from "./db";

export async function takeRateLimit(key: string, max: number, windowMs: number) {
  await sql(
    `create table if not exists rate_limit (
      key text primary key,
      count integer not null,
      reset_at timestamptz not null
    )`,
  );
  const resetAt = new Date(Date.now() + windowMs).toISOString();
  const rows = await sql<{ count: number }>(
    `insert into rate_limit (key, count, reset_at)
     values ($1, 1, $2)
     on conflict (key) do update
       set count = case when rate_limit.reset_at <= now() then 1 else rate_limit.count + 1 end,
           reset_at = case when rate_limit.reset_at <= now() then excluded.reset_at else rate_limit.reset_at end
       where rate_limit.reset_at <= now() or rate_limit.count < $3
     returning count`,
    [key, resetAt, max],
  );
  return rows.length > 0;
}
