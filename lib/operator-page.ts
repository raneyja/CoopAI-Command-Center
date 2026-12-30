import { cache } from "react";
import { coopaiSignInOn } from "@/lib/signin-config";
import { operatorAccess } from "@/lib/store";
import { currentViewer, type Viewer } from "@/lib/viewer";

export function customerOperatorOpen() {
  return !coopaiSignInOn();
}

export const openOperator = cache(async (): Promise<{ viewer: Viewer; founder: boolean } | null> => {
  if (!customerOperatorOpen()) return null;
  const viewer = await currentViewer();
  if (!viewer) return null;
  const access = await operatorAccess(viewer.stage, viewer);
  if (!access.operator) return null;
  return { viewer, founder: access.founder };
});

export async function operatorRailHref() {
  return (await openOperator()) ? "/operator" : undefined;
}
