import { redirect } from "next/navigation";
import { googleReady, signInReady } from "@/lib/config";
import { currentSession } from "@/lib/session";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const session = await currentSession();
  if (session) redirect("/home");
  const params = await searchParams;
  const ready = signInReady();

  return (
    <main>
      <h1>Account door</h1>
      <p className="muted">Throwaway sign-in check. Invented data only.</p>
      {!ready ? (
        <div className="card">
          <p>Sign-in is closed until this app has its public address and invited email.</p>
        </div>
      ) : (
        <div className="stack">
          <div className="card">
            {googleReady() ? (
              <form method="post" action="/api/google">
                <button type="submit">Continue with Google</button>
              </form>
            ) : (
              <p>Google sign-in is closed until the Google values are set.</p>
            )}
          </div>
          <div className="card">
            <form method="post" action="/api/email-link">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" autoComplete="email" required />
              <button type="submit">Email a sign-in link</button>
            </form>
            {params.sent ? (
              <p>If this address can sign in, a link is on its way. Open it, then press Continue.</p>
            ) : null}
            {params.error ? <p>Unable to sign in.</p> : null}
          </div>
        </div>
      )}
    </main>
  );
}
