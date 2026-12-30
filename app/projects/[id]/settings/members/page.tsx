import Link from "next/link";
import { changeRole, invitePerson, removePerson, renamePerson } from "@/app/actions";
import { EditScope, NameEdit } from "@/components/NameEdit";
import { first, Notice } from "@/components/Notice";
import { SettingsFrame } from "@/components/SettingsFrame";
import { findMember, roleLabel } from "@/lib/members";
import { openManagedProject } from "@/lib/project-page";
import { customerSeat } from "@/lib/store";
import { ROLES } from "@/lib/types";

export default async function MembersPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const opened = await openManagedProject(id);
  if (!opened) return null;
  const { project, role, viewer } = opened;
  const seat = await customerSeat(viewer.stage, viewer);
  if (seat?.legacy === false) {
    return (
      <SettingsFrame projectId={project.id} projectName={project.name} tab="general" title="Project settings">
        <section className="card">
          <p>
            Invite a person and assign projects on <Link href="/people">People</Link>.
          </p>
        </section>
      </SettingsFrame>
    );
  }
  const canManage = role === "admin";
  const you = findMember(project.members, viewer);
  const admins = project.members.filter((member) => member.role === "admin").length;
  const count = project.members.length === 1 ? "1 person" : `${project.members.length} people`;
  const people = [...project.members].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  return (
    <SettingsFrame
      projectId={project.id}
      projectName={project.name}
      tab="members"
      title="Members"
      lede={`Who is on ${project.name}.`}
    >
      <Notice
        n={first(query.n)}
        name={first(query.name)}
        child={first(query.child)}
        parent={first(query.parent)}
        structure={first(query.structure)}
        added={first(query.added)}
        skipped={first(query.skipped)}
        what={first(query.what)}
      />
      <section className="card">
        <p className="hint">{count}</p>
        <EditScope>
        <table className="sheet">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {people.map((member) => {
              const isYou = member.id === you?.id;
              const onlyAdmin = isYou && member.role === "admin" && admins === 1;
              return (
                <tr key={member.id}>
                  <td data-label="Name">
                    <div className="name-block">
                      <NameEdit
                        id={member.id}
                        name={member.name}
                        action={renamePerson}
                        fields={{ projectId: project.id, memberId: member.id }}
                        canEdit={canManage}
                      />
                      {member.email ? <div className="person-email">{member.email}</div> : null}
                      {isYou ? <div className="person-email">You</div> : null}
                    </div>
                  </td>
                  <td data-label="Role">
                    {canManage && !onlyAdmin ? (
                      <form action={changeRole} className="role-form">
                        <input type="hidden" name="projectId" value={project.id} />
                        <input type="hidden" name="memberId" value={member.id} />
                        <select name="role" defaultValue={member.role} aria-label={`Role for ${member.name}`}>
                          {ROLES.map((item) => (
                            <option key={item} value={item}>
                              {roleLabel(item)}
                            </option>
                          ))}
                        </select>
                        <button className="ghost">Save</button>
                      </form>
                    ) : (
                      <span className="role-pill">{roleLabel(member.role)}</span>
                    )}
                  </td>
                  <td data-label="">
                    {canManage && !isYou ? (
                      <form action={removePerson}>
                        <input type="hidden" name="projectId" value={project.id} />
                        <input type="hidden" name="memberId" value={member.id} />
                        <button className="ghost">Remove</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </EditScope>
        {canManage ? (
          <form action={invitePerson} className="invite-grid">
            <input type="hidden" name="projectId" value={project.id} />
            <label className="entry wide">
              <span>People</span>
              <textarea name="people" required rows={3} autoComplete="off" />
              <span className="hint">One person on each line. The email follows the last comma.</span>
            </label>
            <label className="entry">
              <span>Role</span>
              <select name="role" defaultValue="member">
                {ROLES.map((item) => (
                  <option key={item} value={item}>
                    {roleLabel(item)}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-actions">
              <button className="primary">Invite</button>
            </div>
          </form>
        ) : null}
        <p className="hint">
          Admins manage people and the project. Members ask questions, build dashboards, and import files. Viewers ask
          questions and read dashboards.
        </p>
      </section>
    </SettingsFrame>
  );
}
