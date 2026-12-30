import { peekSignInLink } from "@/lib/session";

export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = params.token ?? "";
  const email = token ? peekSignInLink(token) : "";
  if (!email) {
    return (
      <main style={{ maxWidth: 420 }}>
        <h1>This link has ended.</h1>
      </main>
    );
  }
  return (
    <main style={{ maxWidth: 420 }}>
      <h1>Continue</h1>
      <p className="sub">Sign in as {email}.</p>
      <form method="post" action="/api/confirm-sign-in">
        <input type="hidden" name="token" value={token} />
        <button type="submit">Continue</button>
      </form>
    </main>
  );
}
