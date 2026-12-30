import { headers } from "next/headers";
import { isInvitedEmail } from "./config";
import { getAuth } from "./auth";

export async function currentSession() {
  const auth = await getAuth();
  if (!auth) return null;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.email || !isInvitedEmail(session.user.email)) return null;
  if (session.user.emailVerified !== true) return null;
  return session;
}
