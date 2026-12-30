import { confirmInvite } from "@/app/invite-actions";
import { first, Notice } from "@/components/Notice";
import { Shell } from "@/components/Shell";
import { emailKey } from "@/lib/members";
import { operatorRailHref } from "@/lib/operator-page";
import { signedOutInvite } from "@/lib/invite-view";
import { coopaiSignInOn } from "@/lib/signin-config";
import { readInviteConfirm } from "@/lib/store";
import { currentViewer } from "@/lib/viewer";

export default async function InviteConfirmPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const query = await searchParams;
  const viewer = await currentViewer();
  const invite = await readInviteConfirm(viewer?.stage ?? "production", token);
  const operatorHref = viewer ? await operatorRailHref() : undefined;
  const signInOn = coopaiSignInOn();
  const mismatch = Boolean(viewer && invite.status === "open" && emailKey(viewer.email) !== emailKey(invite.email));

  return (
    <Shell viewerName={viewer?.name ?? ""} projects={[]} operatorHref={operatorHref}>
      <Notice n={first(query.n)} name={first(query.name)} />
      {!viewer && !signInOn ? (
        <>
          <h1>{signedOutInvite().title}</h1>
          <p className="sub">{signedOutInvite().line}</p>
        </>
      ) : invite.status === "missing" ? (
        <>
          <h1>That invite link is not here.</h1>
        </>
      ) : invite.status === "expired" ? (
        <>
          <h1>This invite link has ended.</h1>
        </>
      ) : !viewer ? (
        <>
          <h1>You are invited to {invite.company}</h1>
          <p className="sub">{invite.invitedBy ? `${invite.invitedBy} invited you` : ""}</p>
          <section className="card confirm-card">
            <p>Confirm with this email address:</p>
            <p>{invite.email}</p>
            <p className="hint">This invite lasts 7 days.</p>
            <p>
              <a className="primary" href={`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`}>
                Sign in
              </a>
            </p>
          </section>
        </>
      ) : mismatch ? (
        <>
          <h1>This invite is for {invite.email}.</h1>
          <p className="sub">You are signed in as {viewer.email}.</p>
          {signInOn ? (
            <form method="post" action="/api/sign-out">
              <button className="primary" type="submit">
                Switch account
              </button>
            </form>
          ) : null}
        </>
      ) : (
        <>
          <h1>You are invited to {invite.company}</h1>
          <p className="sub">{invite.invitedBy ? `${invite.invitedBy} invited you` : ""}</p>
          <section className="card confirm-card">
            <p>Confirm with this email address:</p>
            <p>{invite.email}</p>
            <p className="hint">This invite lasts 7 days.</p>
            <form action={confirmInvite}>
              <input type="hidden" name="token" value={token} />
              <div className="form-actions">
                <button className="primary" type="submit">
                  Confirm invite
                </button>
              </div>
            </form>
          </section>
        </>
      )}
    </Shell>
  );
}
