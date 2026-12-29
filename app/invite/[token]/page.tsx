import { confirmInvite } from "@/app/invite-actions";
import { first, Notice } from "@/components/Notice";
import { Shell } from "@/components/Shell";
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

  return (
    <Shell viewerName={viewer?.name ?? ""} projects={[]}>
      <Notice n={first(query.n)} name={first(query.name)} />
      {!viewer ? (
        <>
          <h1>Confirm your invite</h1>
          <p className="sub">Sign in to confirm.</p>
        </>
      ) : invite.status === "missing" ? (
        <>
          <h1>That invite link is not here.</h1>
        </>
      ) : invite.status === "expired" ? (
        <>
          <h1>This invite link has ended.</h1>
        </>
      ) : (
        <>
          <h1>Confirm your invite</h1>
          <p className="sub">
            {invite.company}
            {invite.invitedBy ? ` · ${invite.invitedBy} invited you` : ""}
          </p>
          <section className="card">
            <p>Confirm with the account you use to open CoopAI.</p>
            <p className="hint">This invite is for {invite.email}.</p>
            <form action={confirmInvite}>
              <input type="hidden" name="token" value={token} />
              <div className="form-actions">
                <button className="primary" type="submit">
                  Confirm
                </button>
              </div>
            </form>
          </section>
        </>
      )}
    </Shell>
  );
}
