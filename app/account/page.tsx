import Link from "next/link";
import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { userHasPassword } from "@/lib/auth";
import { googleReady, coopaiSignInOn } from "@/lib/signin-config";
import { customerSeat, listProjectShells } from "@/lib/store";
import { currentViewer } from "@/lib/viewer";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string; saved?: string; error?: string }>;
}) {
  if (!coopaiSignInOn()) redirect("/");
  const viewer = await currentViewer();
  if (!viewer) redirect("/sign-in?next=/account");
  const params = await searchParams;
  const setup = params.setup === "1";
  const hasPassword = await userHasPassword(viewer.email);
  const seat = await customerSeat(viewer.stage, viewer);
  const projects = await listProjectShells(viewer.stage, viewer);

  return (
    <Shell
      viewerName={viewer.name}
      viewerRole={seat?.role === "standard" ? "Standard user" : seat?.role === "admin" ? "Admin" : undefined}
      projects={projects.map((project) => ({ id: project.id, name: project.name }))}
      peopleHref={seat?.role === "admin" ? "/people" : undefined}
      logHref={seat?.role === "admin" ? "/log" : undefined}
    >
      <h1>{setup ? "You are in" : "Account"}</h1>
      <p className="sub">{setup ? "Set a password or connect Google, or skip for now." : viewer.email}</p>
      {params.saved ? <p className="hint">The password was saved.</p> : null}
      {params.error ? <p className="hint">Unable to sign in.</p> : null}
      <section className="card" style={{ marginTop: 16, maxWidth: 420 }}>
        <form method="post" action="/api/password-set">
          <input type="hidden" name="next" value={setup ? "/" : "/account"} />
          {hasPassword ? (
            <label className="entry" htmlFor="current">
              <span>Current password</span>
              <input id="current" name="current" type="password" autoComplete="current-password" required />
            </label>
          ) : null}
          <label className="entry" htmlFor="password">
            <span>{hasPassword ? "New password" : "Password"}</span>
            <input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
          </label>
          <div className="form-actions">
            <button className="primary" type="submit">
              {hasPassword ? "Change password" : "Save password"}
            </button>
          </div>
        </form>
        {googleReady() ? (
          <form method="post" action="/api/google" style={{ marginTop: 16 }}>
            <input type="hidden" name="next" value="/" />
            <button className="ghost" type="submit">
              Connect Google
            </button>
          </form>
        ) : null}
        {setup ? (
          <p className="hint">
            <Link href="/">Skip</Link>
          </p>
        ) : null}
      </section>
    </Shell>
  );
}
