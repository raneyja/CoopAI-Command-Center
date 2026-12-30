"use client";

import { useEffect, useState } from "react";

export function ConfirmSignIn({ next }: { next: string }) {
  const [token, setToken] = useState("");
  useEffect(() => {
    const raw = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
    setToken(new URLSearchParams(raw).get("token")?.trim() ?? "");
  }, []);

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
