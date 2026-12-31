import Link from "next/link";
import { redirect } from "next/navigation";
import { SignedOutFrame } from "@/components/SignedOutFrame";
import { afterSignInPath } from "@/lib/after-sign-in";
import { safeReturnPath } from "@/lib/return-path";
import { googleReady, coopaiSignInOn } from "@/lib/signin-config";
import { currentViewer } from "@/lib/viewer";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string; next?: string; reset?: string }>;
}) {
  if (!coopaiSignInOn()) redirect("/");
  const viewer = await currentViewer();
  const params = await searchParams;
  const next = safeReturnPath(params.next ?? "/");
  if (viewer) redirect(await afterSignInPath(viewer.email, next));

  return (
    <SignedOutFrame>
      <p className="brand-line">CoopAI</p>
      <h1>Sign in</h1>
      <p className="sub">Your projects, one place to ask.</p>
      <form method="post" action="/api/password-sign-in">
        <input type="hidden" name="next" value={next} />
        <label className="entry" htmlFor="email">
          <span>Work email</span>
          <input id="email" name="email" type="email" autoComplete="username" required />
        </label>
        <label className="entry" htmlFor="password">
          <span>Password</span>
          <input id="password" name="password" type="password" autoComplete="current-password" required />
        </label>
        <div className="form-actions">
          <button className="primary" type="submit">
            Sign in
          </button>
        </div>
      </form>
      {googleReady() ? (
        <form method="post" action="/api/google" className="signin-extra">
          <input type="hidden" name="next" value={next} />
          <button className="ghost" type="submit">
            Continue with Google
          </button>
        </form>
      ) : null}
      <form method="post" action="/api/email-link" className="signin-extra">
        <input type="hidden" name="next" value={next} />
        <label className="entry" htmlFor="link-email">
          <span>Or use a link sent to your email</span>
          <input id="link-email" name="email" type="email" autoComplete="email" required />
        </label>
        <div className="form-actions">
          <button className="ghost" type="submit">
            Email a sign-in link
          </button>
        </div>
      </form>
      {params.sent ? <p className="hint">If this address can sign in, a link is on its way. Open it, then press Continue.</p> : null}
      {params.reset ? <p className="hint">The password was saved. Sign in with the new password.</p> : null}
      {params.error ? <p className="hint">Unable to sign in.</p> : null}
      <p className="hint">
        <Link href="/sign-in/forgot">Forgot password?</Link>
      </p>
    </SignedOutFrame>
  );
}
