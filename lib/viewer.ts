import { headers } from "next/headers";
import { getIdentity } from "../cursor/identity.js";
import { noteSignIn } from "./store";
import type { DataStage } from "./types";

export type Viewer = {
  name: string;
  email: string;
  sub: string;
  stage: DataStage;
};

export async function currentViewer(): Promise<Viewer | null> {
  const identity = await getIdentity(await headers());
  if (!identity.verified || identity.kind === "key") return null;
  const name = typeof identity.name === "string" ? identity.name : "";
  const email = typeof identity.email === "string" ? identity.email : "";
  const sub = typeof identity.sub === "string" ? identity.sub : "";
  if (!sub) return null;
  const stage: DataStage = identity.stage === "preview" ? "preview" : "production";
  const viewer = { name, email, sub, stage };
  await noteSignIn(stage, viewer);
  return viewer;
}
