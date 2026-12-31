import { oncePerRequest } from "./request-scope";
import { headers } from "next/headers";
import { getIdentity } from "../cursor/identity.js";
import { founderMatchProblem } from "./signin-access";
import { emailKey } from "./members";
import { noteSignIn, staffRecord } from "./store";
import { currentCoopaiSession } from "./session";
import { coopaiSignInOn, dataStage, ignoreHostIdentity, viewerStage } from "./signin-config";
import { publishedHost } from "./origin";
import type { DataStage } from "./types";

export type Viewer = {
  name: string;
  email: string;
  sub: string;
  stage: DataStage;
  founderNote?: string;
};

export function currentViewer(): Promise<Viewer | null> {
  return oncePerRequest("viewer", resolveViewer);
}

async function resolveViewer(): Promise<Viewer | null> {
  if (coopaiSignInOn()) {
    const session = await currentCoopaiSession();
    if (session?.sub) {
      const stage = viewerStage();
      const viewer = { name: session.name, email: session.email, sub: session.sub, stage };
      await noteSignIn(stage, viewer);
      return viewer;
    }
    const fallback = await founderHostFallback();
    if (fallback) return fallback;
    if (ignoreHostIdentity()) return null;
  }
  const identity = await getIdentity(await headers());
  if (!identity.verified || identity.kind === "key") return null;
  const name = typeof identity.name === "string" ? identity.name : "";
  const email = typeof identity.email === "string" ? identity.email : "";
  const sub = typeof identity.sub === "string" ? identity.sub : "";
  if (!sub) return null;
  const stage = viewerStage(identity.stage);
  const viewer = { name, email, sub, stage };
  await noteSignIn(stage, viewer);
  return viewer;
}

async function founderHostFallback(): Promise<Viewer | null> {
  const problem = await founderMatchProblem();
  if (!problem) return null;
  const identity = await getIdentity(await headers());
  if (!identity.verified || identity.kind === "key") return null;
  const email = typeof identity.email === "string" ? identity.email : "";
  const sub = typeof identity.sub === "string" ? identity.sub : "";
  if (!email || !sub) return null;
  const founder = await staffRecord(dataStage(), email);
  const stage = viewerStage(identity.stage);
  const viewer = {
    name: founder?.name || (typeof identity.name === "string" ? identity.name : "") || email,
    email: founder?.email || email,
    sub: founder?.sub || sub,
    stage,
    founderNote: publishedHost()
      ? `${problem} You can still open the app with the host sign-in while it is private.`
      : problem,
  };
  await noteSignIn(stage, viewer);
  return viewer;
}
