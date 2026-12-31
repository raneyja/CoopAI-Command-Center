import { first, Notice } from "@/components/Notice";
import { Shell } from "@/components/Shell";
import { coopaiSignInOn } from "@/lib/signin-config";
import { shellPerson } from "@/lib/shell-person";
import { readPendingInvite } from "@/lib/store";
import { currentViewer } from "@/lib/viewer";
import { redirect } from "next/navigation";

export default async function PendingInvitePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!coopaiSignInOn()) redirect("/");
  const viewer = await currentViewer();
  if (!viewer) redirect("/sign-in?next=/invite/pending");
  const query = await searchParams;
  const invite = await readPendingInvite(viewer.stage, viewer.email);

  return (
    <Shell {...shellPerson(viewer)} projects={[]}>
      <Notice n={first(query.n)} name={first(query.name)} />
      {invite.status === "missing" ? (
        <h1>That invite link is not here.</h1>
      ) : invite.status === "expired" ? (
        <h1>This invite link has ended.</h1>
      ) : (
        <>
          <h1>You are invited to {invite.company}</h1>
          <p className="sub">{invite.invitedBy ? `${invite.invitedBy} invited you` : ""}</p>
          <p>Accept with this email address:</p>
          <p>{invite.email}</p>
          <form method="post" action="/api/accept-invite">
            <input type="hidden" name="pending" value="1" />
            <div className="form-actions">
              <button className="primary" type="submit">
                Accept invite
              </button>
            </div>
          </form>
        </>
      )}
    </Shell>
  );
}
