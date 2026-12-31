export const PUBLISHED_APP_ORIGIN = "https://app.coopai.space";
export const PUBLISHED_VENDOR_ORIGIN = "https://customers.coopai.space";
export const PREVIOUS_PUBLISHED_APP_HOST = "coopai-command-center-1-0.apps.grok.bot";

export const SERVER_ACTION_ALLOWED_ORIGINS = [
  new URL(PUBLISHED_APP_ORIGIN).host,
  PREVIOUS_PUBLISHED_APP_HOST,
  "*.apps.grok.bot",
];

export function publishedHost() {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}

export function appPublicOrigin() {
  const named = cleanOrigin(process.env.COOPAI_APP_ORIGIN);
  if (named) return named;
  if (publishedHost()) return PUBLISHED_APP_ORIGIN;
  const port = process.env.PORT?.trim() || "3000";
  return `http://127.0.0.1:${port}`;
}

export function vendorPublicOrigin() {
  const named = cleanOrigin(process.env.COOPAI_VENDOR_ORIGIN);
  if (named) return named;
  if (publishedHost() || process.env.NODE_ENV === "production") return PUBLISHED_VENDOR_ORIGIN;
  return "http://127.0.0.1:43111";
}

function cleanOrigin(value: string | undefined) {
  const raw = value?.trim() ?? "";
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (url.username || url.password) return "";
    return url.origin;
  } catch {
    return "";
  }
}
