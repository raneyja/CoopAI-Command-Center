import { appPublicOrigin } from "./origin";

export function writeAllowed(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return true;
  if (site) return false;
  const origin = request.headers.get("origin");
  return origin === appPublicOrigin();
}
