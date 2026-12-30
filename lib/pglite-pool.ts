import type { PGlite } from "@electric-sql/pglite";

type QueryArg = string | { text: string; values?: unknown[] };

function asQuery(text: QueryArg, values?: unknown[]) {
  if (typeof text === "object") return { sql: text.text, params: text.values ?? [] };
  return { sql: text, params: values ?? [] };
}

export function createPglitePool(db: PGlite) {
  let chain: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(fn: () => Promise<T>) => {
    const next = chain.then(fn, fn);
    chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };

  const query = (text: QueryArg, values?: unknown[]) =>
    enqueue(async () => {
      const { sql, params } = asQuery(text, values);
      const result = await db.query(sql, params);
      return {
        rows: result.rows,
        rowCount: result.rows.length,
        command: "",
        oid: 0,
        fields: [],
      };
    });

  const client = {
    query,
    release() {},
  };

  return {
    query,
    async connect() {
      return client;
    },
    async end() {},
    on() {
      return this;
    },
  };
}
