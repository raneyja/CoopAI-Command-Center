import { signInReady } from "@/lib/config";

export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = params.token?.trim() ?? "";
  const ready = signInReady();

  return (
    <main>
      <h1>Finish signing in</h1>
      {!ready ? (
        <p>Sign-in is closed until this app has its public address and invited email.</p>
      ) : !token ? (
        <p>This sign-in link is missing.</p>
      ) : (
        <div className="card">
          <p>Press Continue to use this one-time link.</p>
          <form method="post" action="/api/confirm-sign-in">
            <input type="hidden" name="token" value={token} />
            <button type="submit">Continue</button>
          </form>
        </div>
      )}
    </main>
  );
}
