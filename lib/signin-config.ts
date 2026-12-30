import { appPublicOrigin, publishedHost } from "./origin";
import type { DataStage } from "./types";

export function coopaiSignInOn() {
  if (process.env.COOPAI_SIGNIN?.trim().toLowerCase() === "off") return false;
  if (publishedHost()) return true;
  return process.env.COOPAI_SIGNIN?.trim().toLowerCase() === "on";
}

export function dataStage(): DataStage {
  return process.env.COOPAI_DATA_STAGE?.trim() === "preview" ? "preview" : "production";
}

export function viewerStage(hostStage?: string): DataStage {
  if (coopaiSignInOn()) return dataStage();
  return hostStage === "preview" ? "preview" : "production";
}

export function googleReady() {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export function cookieSecure() {
  return appPublicOrigin().startsWith("https://");
}

export function ignoreHostIdentity() {
  return coopaiSignInOn();
}
