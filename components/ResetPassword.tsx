"use client";

import { useEffect, useState } from "react";

export function ResetPassword({ error }: { error: boolean }) {
  const [token, setToken] = useState("");
  useEffect(() => {
    const raw = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
    setToken(new URLSearchParams(raw).get("token")?.trim() ?? "");
  }, []);

  return (
    <main className="signed-out">
      <section className="card signin-card">
        <p className="brand-line">CoopAI</p>
        <h1>Choose a new password</h1>
        {!token ? (
          <p>This reset link is missing.</p>
        ) : (
          <form method="post" action="/api/password-reset">
            <input type="hidden" name="token" value={token} />
            <label className="entry" htmlFor="password">
              <span>New password</span>
              <input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
            </label>
            <div className="form-actions">
              <button className="primary" type="submit">
                Save password
              </button>
            </div>
          </form>
        )}
        {error ? <p className="hint">Unable to sign in.</p> : null}
      </section>
    </main>
  );
}
