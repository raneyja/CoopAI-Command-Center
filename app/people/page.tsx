import { assignPersonProjects, cancelPersonInvite, changePersonRole, invitePerson, removeCustomerPerson, resendPersonInvite } from "@/app/people-actions";
import { LockedWork } from "@/components/LockedWork";
import { first, Notice } from "@/components/Notice";
import { PeopleControls } from "@/components/PeopleControls";
import { Shell } from "@/components/Shell";
import { operatorRailHref } from "@/lib/operator-page";
import { seatsUsedLine } from "@/lib/operators";
import { coopaiSignInOn } from "@/lib/signin-config";
import { customerPeople, customerSeat, listProjectShells, noteAccessDenied, subscriptionLock } from "@/lib/store";
import { redirect } from "next/navigation";
import { currentViewer } from "@/lib/viewer";

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await currentViewer();
  const query = await searchParams;
  if (!viewer) {
    if (coopaiSignInOn()) redirect("/sign-in");
    return (
      <Shell viewerName="" projects={[]}>
        <h1>Sign in to open this page.</h1>
      </Shell>
    );
  }
  const operatorHref = await operatorRailHref();
  const lock = await subscriptionLock(viewer.stage, viewer);
  if (lock) return <LockedWork viewerName={viewer.name} sentence={lock.sentence} operatorHref={operatorHref} />;
  const seat = await customerSeat(viewer.stage, viewer);
  const listed = await customerPeople(viewer.stage, viewer);
  const projects = await listProjectShells(viewer.stage, viewer);
  if (!seat || seat.role !== "admin" || !listed) {
    await noteAccessDenied(viewer.stage, viewer);
    return (
      <Shell viewerName={viewer.name} projects={projects.map((project) => ({ id: project.id, name: project.name }))} operatorHref={operatorHref}>
        <h1>This page is not here.</h1>
      </Shell>
    );
  }

  return (
    <Shell
      viewerName={viewer.name}
      viewerRole="Admin"
      projects={projects.map((project) => ({ id: project.id, name: project.name }))}
      peopleHref="/people"
      logHref="/log"
      operatorHref={operatorHref}
    >
      <Notice n={first(query.n)} name={first(query.name)} />
      <h1>People</h1>
      <p className="sub">{listed.name}</p>
      {listed.seatLimit ? <p className="sub">{seatsUsedLine(listed.seatsUsed, listed.seatsBought)}</p> : null}
      {coopaiSignInOn() ? (
        <PeopleControls
          people={listed.people.map((person) => ({
            email: person.email,
            name: person.name,
            role: person.role === "standard" ? "standard" : "admin",
            projectIds: person.projectIds,
            status: person.status,
            heldBy: person.heldBy,
          }))}
          invites={listed.invites.map((invite) => ({
            id: invite.id,
            name: invite.name,
            email: invite.email,
            role: invite.role === "standard" ? "standard" : "admin",
            status: invite.status,
          }))}
          projects={listed.projects}
        />
      ) : (
      <>
      <section className="card people-board">
        {listed.people.length === 0 ? <p className="hint">No people yet.</p> : null}
        {listed.people.map((person) => (
          <div key={person.email} className="person-card">
            <strong>{person.name || person.email}</strong>
            <p className="hint">{person.email}</p>
            <form action={changePersonRole}>
              <input type="hidden" name="email" value={person.email} />
              <label className="entry">
                <span>Role</span>
                <select name="role" defaultValue={person.role}>
                  <option value="admin">Admin</option>
                  <option value="standard">Standard user</option>
                </select>
              </label>
              <div className="form-actions">
                <button className="ghost" type="submit">
                  Save role
                </button>
              </div>
            </form>
            {person.role === "standard" ? (
              <form action={assignPersonProjects}>
                <input type="hidden" name="email" value={person.email} />
                <fieldset className="entry">
                  <legend>Projects</legend>
                  {listed.projects.map((project) => (
                    <label key={project.id} className="entry check">
                      <input type="checkbox" name="projectId" value={project.id} defaultChecked={person.projectIds.includes(project.id)} />
                      <span>{project.name}</span>
                    </label>
                  ))}
                </fieldset>
                <div className="form-actions">
                  <button className="ghost" type="submit">
                    Save projects
                  </button>
                </div>
              </form>
            ) : null}
            <form action={removeCustomerPerson}>
              <input type="hidden" name="email" value={person.email} />
              <div className="form-actions">
                <button className="ghost" type="submit">
                  Remove
                </button>
              </div>
            </form>
          </div>
        ))}
      </section>
      {listed.invites.length > 0 ? (
        <section className="card invites-card" style={{ marginTop: 16 }}>
          <h2>Invites</h2>
          {listed.invites.map((invite) => (
            <div key={invite.id}>
              <p>
                {invite.name} · {invite.email} · {invite.role === "standard" ? "Standard user" : "Admin"}
              </p>
              <div className="form-actions">
                <form action={resendPersonInvite}>
                  <input type="hidden" name="inviteId" value={invite.id} />
                  <button className="ghost" type="submit">
                    Resend
                  </button>
                </form>
                <form action={cancelPersonInvite}>
                  <input type="hidden" name="inviteId" value={invite.id} />
                  <button className="ghost" type="submit">
                    Cancel
                  </button>
                </form>
              </div>
            </div>
          ))}
        </section>
      ) : null}
      <form className="card invite-card" action={invitePerson} style={{ marginTop: 16 }}>
        <h2>Invite a person</h2>
        <label className="entry">
          <span>Name</span>
          <input name="name" required maxLength={80} autoComplete="off" />
        </label>
        <label className="entry">
          <span>Email</span>
          <input name="email" type="email" required maxLength={120} autoComplete="off" />
        </label>
        <label className="entry">
          <span>Role</span>
          <select name="role" defaultValue="standard">
            <option value="admin">Admin</option>
            <option value="standard">Standard user</option>
          </select>
        </label>
        <div className="form-actions">
          <button className="primary" type="submit">
            Save invite
          </button>
        </div>
      </form>
      </>
      )}
    </Shell>
  );
}
