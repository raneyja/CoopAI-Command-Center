import { redirect } from "next/navigation";
import { googleReady, coopaiSignInOn } from "@/lib/signin-config";
import { currentViewer } from "@/lib/viewer";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string; next?: string }>;
}) {
  if (!coopaiSignInOn()) redirect("/");
  const viewer = await currentViewer();
  const params = await searchParams;
  const next = safeNext(params.next ?? "/");
  if (viewer) redirect(next);

  return (
    <main className="content" style={{ maxWidth: 420, margin: "48px auto" }}>
      <h1>Sign in</h1>
      <p className="sub">{googleReady() ? "Use Google or a link sent to your email." : "Use a link sent to your email."}</p>
      {googleReady() ? (
        <section className="card">
          <form method="post" action="/api/google">
            <input type="hidden" name="next" value={next} />
            <button className="primary" type="submit">
              Continue with Google
            </button>
          </form>
        </section>
      ) : null}
      <section className="card" style={{ marginTop: 16 }}>
        <form method="post" action="/api/email-link">
          <input type="hidden" name="next" value={next} />
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required />
          <div className="form-actions">
            <button className="primary" type="submit">
              Email a sign-in link
            </button>
          </div>
        </form>
        {params.sent ? <p className="hint">If this address can sign in, a link is on its way. Open it, then press Continue.</p> : null}
        {params.error ? <p className="hint">Unable to sign in.</p> : null}
      </section>
    </main>
  );
}

function safeNext(value: string) {
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}
