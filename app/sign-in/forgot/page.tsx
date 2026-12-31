import Link from "next/link";
import { SignedOutFrame } from "@/components/SignedOutFrame";
import { coopaiSignInOn } from "@/lib/signin-config";
import { redirect } from "next/navigation";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string }>;
}) {
  if (!coopaiSignInOn()) redirect("/");
  const params = await searchParams;
  return (
    <SignedOutFrame>
      <p className="brand-line">CoopAI</p>
      <h1>Forgot password</h1>
      <p className="sub">Enter the work email for this account.</p>
      <form method="post" action="/api/password-forgot">
        <label className="entry" htmlFor="email">
          <span>Work email</span>
          <input id="email" name="email" type="email" autoComplete="username" required />
        </label>
        <div className="form-actions">
          <button className="primary" type="submit">
            Email a reset link
          </button>
        </div>
      </form>
      {params.sent ? <p className="hint">If this address can sign in, a reset link is on its way.</p> : null}
      <p className="hint">
        <Link href="/sign-in">Back to sign in</Link>
      </p>
    </SignedOutFrame>
  );
}
