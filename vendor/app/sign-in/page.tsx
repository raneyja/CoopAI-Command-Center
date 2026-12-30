import { googleReady } from "@/lib/mail";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const params = await searchParams;
  return (
    <main style={{ maxWidth: 420 }}>
      <h1>Sign in</h1>
      <p className="sub">{googleReady() ? "Use Google or a link sent to your email." : "Use a link sent to your email."}</p>
      {googleReady() ? (
        <section className="card">
          <form method="post" action="/api/google">
            <button type="submit">Continue with Google</button>
          </form>
        </section>
      ) : null}
      <section className="card">
        <form method="post" action="/api/email-link">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required />
          <button type="submit">Email a sign-in link</button>
        </form>
        {params.sent ? <p className="hint">If this address can sign in, a link is on its way.</p> : null}
        {params.error ? <p className="hint">Unable to sign in.</p> : null}
      </section>
    </main>
  );
}
