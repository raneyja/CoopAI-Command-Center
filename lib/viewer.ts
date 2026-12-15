import { headers } from "next/headers";
import { getIdentity } from "../cursor/identity.js";
import type { DataStage } from "./types";

export type Viewer = {
  name: string;
  stage: DataStage;
};

export async function currentViewer(): Promise<Viewer | null> {
  const identity = await getIdentity(await headers());
  if (!identity.verified) return null;
  const name = typeof identity.name === "string" ? identity.name : "";
  const stage: DataStage = identity.stage === "preview" ? "preview" : "production";
  return { name, stage };
}
