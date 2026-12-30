export function publishedHost() {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}

export function fixedOrigin() {
  const raw = process.env.TEST_APP_ORIGIN?.trim() ?? "";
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

export function invitedEmail() {
  return (process.env.TEST_INVITED_EMAIL?.trim() ?? "").toLowerCase();
}

export function googleReady() {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export function mailReady() {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function signInReady() {
  return Boolean(fixedOrigin() && invitedEmail());
}

export function emailKey(value: string) {
  return value.trim().toLowerCase();
}

export function isInvitedEmail(value: string) {
  const invited = invitedEmail();
  return Boolean(invited) && emailKey(value) === invited;
}

export function cookieSecure() {
  return fixedOrigin().startsWith("https://");
}
