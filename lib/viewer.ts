import { headers } from "next/headers";
import { getIdentity } from "../cursor/identity.js";
import { noteSignIn } from "./store";
import { currentCoopaiSession } from "./session";
import { coopaiSignInOn, ignoreHostIdentity, viewerStage } from "./signin-config";
import type { DataStage } from "./types";

export type Viewer = {
  name: string;
  email: string;
  sub: string;
  stage: DataStage;
};

export async function currentViewer(): Promise<Viewer | null> {
  if (coopaiSignInOn()) {
    const session = await currentCoopaiSession();
    if (session?.sub) {
      const stage = viewerStage();
      const viewer = { name: session.name, email: session.email, sub: session.sub, stage };
      await noteSignIn(stage, viewer);
      return viewer;
    }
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
