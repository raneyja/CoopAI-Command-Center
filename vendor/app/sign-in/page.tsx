import { askCustomer } from "@/lib/door-client";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const params = await searchParams;
  const config = await askCustomer("/api/staff/config", {});
  const google = Boolean((config.payload as { google?: boolean } | null)?.google);
  return (
    <main className="signin">
      <h1>Sign in</h1>
      <p className="sub">{google ? "Use Google or a link sent to your email." : "Use a link sent to your email."}</p>
      {config.unreachable ? <p className="hint">The customer app cannot be reached.</p> : null}
      {google ? (
        <section className="card">
          <form method="post" action="/api/google">
            <button className="primary" type="submit">
              Continue with Google
            </button>
          </form>
        </section>
      ) : null}
      <section className="card">
        <form method="post" action="/api/email-link">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required />
          <button className="primary" type="submit">
            Email a sign-in link
          </button>
        </form>
        {params.sent ? <p className="hint">If this address can sign in, a link is on its way. Open it, then press Continue.</p> : null}
        {params.error === "reach" ? <p className="hint">The customer app cannot be reached.</p> : null}
        {params.error && params.error !== "reach" ? <p className="hint">Unable to sign in.</p> : null}
      </section>
    </main>
  );
}
