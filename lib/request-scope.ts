import { AsyncLocalStorage } from "node:async_hooks";
import { cache } from "react";

type Scope = Map<string, unknown>;

const explicit = new AsyncLocalStorage<Scope>();
const rendered = cache((): Scope => new Map());

/** Shares reads for the length of one request handled outside page rendering. */
export function inRequest<T>(run: () => Promise<T>): Promise<T> {
  return explicit.getStore() ? run() : explicit.run(new Map(), run);
}

function current(): Scope {
  // Outside a render React's cache returns a new map each call, so nothing is shared.
  return explicit.getStore() ?? rendered();
}

export function oncePerRequest<T>(key: string, load: () => Promise<T>): Promise<T> {
  const scope = current();
  const held = scope.get(key) as Promise<T> | undefined;
  if (held) return held;
  const loading = load();
  scope.set(key, loading);
  loading.catch(() => {
    if (scope.get(key) === loading) scope.delete(key);
  });
  return loading;
}

export function forgetInRequest(prefix: string) {
  const scope = current();
  for (const key of [...scope.keys()]) if (key.startsWith(prefix)) scope.delete(key);
}
