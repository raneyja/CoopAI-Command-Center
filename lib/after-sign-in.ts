import { pendingInvitePath } from "./store";
import { safeReturnPath } from "./return-path";
import { dataStage } from "./signin-config";

export async function afterSignInPath(email: string, next: string) {
  const safe = safeReturnPath(next);
  if (safe !== "/") return safe;
  return (await pendingInvitePath(dataStage(), email)) || "/";
}
