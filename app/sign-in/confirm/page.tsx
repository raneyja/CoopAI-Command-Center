import { coopaiSignInOn } from "@/lib/signin-config";
import { redirect } from "next/navigation";

export default async function ConfirmSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; next?: string }>;
}) {
  if (!coopaiSignInOn()) redirect("/");
  const params = await searchParams;
  const token = params.token?.trim() ?? "";
  const next = safeNext(params.next ?? "/");

  return (
    <main className="content" style={{ maxWidth: 420, margin: "48px auto" }}>
      <h1>Finish signing in</h1>
      {!token ? (
        <p>This sign-in link is missing.</p>
      ) : (
        <section className="card">
          <p>Press Continue to use this one-time link.</p>
          <form method="post" action="/api/confirm-sign-in">
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="next" value={next} />
            <button className="primary" type="submit">
              Continue
            </button>
          </form>
        </section>
      )}
    </main>
  );
}

function safeNext(value: string) {
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}
