import Link from "next/link";
import { first, Notice } from "@/components/Notice";
import { SignedOutFrame } from "@/components/SignedOutFrame";
import { Shell } from "@/components/Shell";
import { emailKey } from "@/lib/members";
import { shellPerson } from "@/lib/shell-person";
import { signedOutInvite } from "@/lib/invite-view";
import { coopaiSignInOn } from "@/lib/signin-config";
import { dataStage } from "@/lib/signin-config";
import { emailIsBrandNew, readInviteConfirm } from "@/lib/store";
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
  const stage = viewer?.stage ?? dataStage();
  const invite = await readInviteConfirm(stage, token);
  const signInOn = coopaiSignInOn();
  const mismatch = Boolean(viewer && invite.status === "open" && emailKey(viewer.email) !== emailKey(invite.email));
  const brandNew = !viewer && signInOn && invite.status === "open" ? await emailIsBrandNew(stage, invite.email) : false;

  const body = (
    <>
      <Notice n={first(query.n)} name={first(query.name)} />
      {!viewer && !signInOn ? (
        <>
          <h1>{signedOutInvite().title}</h1>
          <p className="sub">{signedOutInvite().line}</p>
        </>
      ) : invite.status === "missing" ? (
        <h1>That invite link is not here.</h1>
      ) : invite.status === "expired" ? (
        <h1>This invite link has ended.</h1>
      ) : !viewer ? (
        <>
          <p className="brand-line">CoopAI</p>
          <h1>You are invited to {invite.company}</h1>
          <p className="sub">{invite.invitedBy ? `${invite.invitedBy} invited you` : ""}</p>
          <p>Accept with this email address:</p>
          <p>{invite.email}</p>
          <p className="hint">This invite lasts 7 days.</p>
          {brandNew ? (
            <form method="post" action="/api/accept-invite">
              <input type="hidden" name="token" value={token} />
              <div className="form-actions">
                <button className="primary" type="submit">
                  Accept invite
                </button>
              </div>
            </form>
          ) : (
            <p>
              <Link className="primary" href={`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`}>
                Sign in
              </Link>
            </p>
          )}
        </>
      ) : mismatch ? (
        <>
          <h1>This invite is for {invite.email}.</h1>
          <p className="sub">You are signed in as {viewer.email}.</p>
          {signInOn ? (
            <form method="post" action="/api/sign-out">
              <input type="hidden" name="next" value={`/invite/${token}`} />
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
          <p>Accept with this email address:</p>
          <p>{invite.email}</p>
          <p className="hint">This invite lasts 7 days.</p>
          <form method="post" action="/api/accept-invite">
            <input type="hidden" name="token" value={token} />
            <div className="form-actions">
              <button className="primary" type="submit">
                Accept invite
              </button>
            </div>
          </form>
        </>
      )}
    </>
  );

  if (!viewer) return <SignedOutFrame>{body}</SignedOutFrame>;
  return (
    <Shell {...shellPerson(viewer)} projects={[]}>
      {body}
    </Shell>
  );
}
