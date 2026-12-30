import { randomBytes } from "node:crypto";
import { sql } from "./db";

async function readOrCreate(name: string) {
  await sql(
    `create table if not exists runtime_keys (
      name text primary key,
      value text not null,
      created_at timestamptz not null default now()
    )`,
  );
  const existing = await sql<{ value: string }>("select value from runtime_keys where name = $1", [name]);
  if (existing[0]?.value) return existing[0].value;
  const value = randomBytes(32).toString("hex");
  await sql("insert into runtime_keys (name, value) values ($1, $2) on conflict (name) do nothing", [name, value]);
  const stored = await sql<{ value: string }>("select value from runtime_keys where name = $1", [name]);
  if (!stored[0]?.value) throw new Error("runtime key missing");
  return stored[0].value;
}

export async function authSecret() {
  return readOrCreate("auth_secret");
}
