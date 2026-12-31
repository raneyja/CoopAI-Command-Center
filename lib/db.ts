import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

import { createPglitePool } from "./pglite-pool";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<PGlite>;
  dbObserve?: (text: string) => void;
  dbAuthPool?: ReturnType<typeof createPglitePool> | pg.Pool;
};

export type Query = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

/** Lets tests count the statements sent to the database. */
export function observeQueries(observe?: (text: string) => void) {
  cache.dbObserve = observe;
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  cache.dbObserve?.(text);
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  const db = await local();
  return (await db.query<T>(text, params)).rows;
}

export async function authPool() {
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return cache.dbPool;
  }
  const db = await local();
  cache.dbAuthPool ??= createPglitePool(db);
  return cache.dbAuthPool;
}

export async function transaction<T>(run: (query: Query) => Promise<T>): Promise<T> {
  cache.dbObserve?.("begin");
  const fn = (query: Query) => run((text, params) => {
    cache.dbObserve?.(text);
    return query(text, params);
  });
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    const client = await cache.dbPool.connect();
    try {
      await client.query("begin");
      const result = await fn(async (text, params = []) => (await client.query(text, params)).rows as never);
      cache.dbObserve?.("commit");
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }
  const db = await local();
  const result = await db.transaction(async (tx) => fn(async (text, params = []) => (await tx.query(text, params)).rows as never));
  cache.dbObserve?.("commit");
  return result;
}

async function local(): Promise<PGlite> {
  const building = process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

async function startLocal(): Promise<PGlite> {
  const named = process.env.COOPAI_PGLITE?.trim();
  const db = new PGlite(named || (process.env.NODE_ENV === "production" ? undefined : ".pglite"));
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set((await db.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name));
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
