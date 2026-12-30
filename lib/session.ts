import { headers } from "next/headers";
import { getAuth } from "./auth";
import { coopaiSignInOn } from "./signin-config";
import { personForVerifiedEmail } from "./signin-access";

export async function currentCoopaiSession() {
  if (!coopaiSignInOn()) return null;
  const auth = await getAuth();
  if (!auth) return null;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.email || session.user.emailVerified !== true) return null;
  const person = await personForVerifiedEmail(session.user.email);
  if (!person) return null;
  return {
    email: session.user.email,
    name: person.name || session.user.name || "",
    sub: person.sub || session.user.id,
  };
}
