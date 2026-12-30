import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { publishedHost } from "./config";
import { createPglitePool } from "./pglite-pool";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const cache = globalThis as unknown as {
  doorPool?: pg.Pool;
  doorLocal?: Promise<PGlite>;
  doorAuthPool?: ReturnType<typeof createPglitePool> | pg.Pool;
};

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  if (databaseUrl !== "") {
    cache.doorPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await cache.doorPool.query(text, params)).rows as T[];
  }
  const db = await local();
  return (await db.query<T>(text, params)).rows;
}

export async function authPool() {
  if (databaseUrl !== "") {
    cache.doorPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return cache.doorPool;
  }
  const db = await local();
  cache.doorAuthPool ??= createPglitePool(db);
  return cache.doorAuthPool;
}

async function local(): Promise<PGlite> {
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (publishedHost() && !building) {
    throw new Error("DATABASE_URL is not set");
  }
  cache.doorLocal ??= startLocal().catch((error: unknown) => {
    cache.doorLocal = undefined;
    throw error;
  });
  return cache.doorLocal;
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
    );
    const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
    for (const file of files.filter((name) => !done.has(name))) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
