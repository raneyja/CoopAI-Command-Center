export const PUBLISHED_APP_ORIGIN = "https://app.coopai.space";
export const PUBLISHED_VENDOR_ORIGIN = "https://customers.coopai.space";
export const PREVIOUS_PUBLISHED_VENDOR_HOST = "coopai-customers.apps.grok.bot";

export const SERVER_ACTION_ALLOWED_ORIGINS = [
  new URL(PUBLISHED_VENDOR_ORIGIN).host,
  PREVIOUS_PUBLISHED_VENDOR_HOST,
];

export function publishedHost() {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}

export function customerOrigin() {
  const named = cleanOrigin(process.env.COOPAI_CUSTOMER_ORIGIN);
  if (named) return named;
  if (publishedHost() || process.env.NODE_ENV === "production") return PUBLISHED_APP_ORIGIN;
  return "http://127.0.0.1:3000";
}

export function vendorOrigin() {
  const named = cleanOrigin(process.env.COOPAI_VENDOR_ORIGIN);
  if (named) return named;
  if (publishedHost() || process.env.NODE_ENV === "production") return PUBLISHED_VENDOR_ORIGIN;
  return "http://127.0.0.1:43111";
}

export function cookieSecure() {
  return vendorOrigin().startsWith("https://");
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
