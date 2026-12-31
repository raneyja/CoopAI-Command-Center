export function safeReturnPath(value: string | null | undefined) {
  const raw = String(value ?? "").trim();
  if (!raw) return "/";
  let current = raw;
  for (let i = 0; i < 4; i += 1) {
    if (!isSafePath(current)) return "/";
    let next = current;
    try {
      next = decodeURIComponent(current);
    } catch {
      return "/";
    }
    if (next === current) break;
    current = next;
  }
  return isSafePath(current) ? rawPath(raw) : "/";
}

function rawPath(value: string) {
  return isSafePath(value) ? value : "/";
}

function isSafePath(value: string) {
  if (!value.startsWith("/")) return false;
  if (value.startsWith("//") || value.startsWith("/\\")) return false;
  if (value.includes("\\") || value.includes("://")) return false;
  if (/[\u0000-\u001F\u007F]/.test(value)) return false;
  if (value.includes("@")) return false;
  try {
    const url = new URL(value, "https://coopai.invalid");
    if (url.origin !== "https://coopai.invalid") return false;
    if (url.username || url.password) return false;
    if (!url.pathname.startsWith("/") || url.pathname.startsWith("//")) return false;
  } catch {
    return false;
  }
  return true;
}

export function withQuery(path: string, query: Record<string, string>) {
  const safe = safeReturnPath(path);
  const url = new URL(safe, "https://coopai.invalid");
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return `${url.pathname}${url.search}${url.hash}`;
}
