"use client";

import { useMemo, useState } from "react";
import {
  assignPersonProjectsNow,
  changePersonRoleNow,
  invitePersonNow,
  resendPersonInviteNow,
  restorePersonNow,
  revokePersonInviteNow,
  revokePersonNow,
  suspendPersonNow,
} from "@/app/people-actions";
import { ActionButton, ActionForm } from "@/components/ActionButton";
import { statusLabel } from "@/lib/people-status";
import type { PersonStatus } from "@/lib/types";

type PersonRow = {
  email: string;
  name: string;
  role: "admin" | "standard";
  projectIds: string[];
  status: "active" | "suspended" | "revoked";
  heldBy: string;
};

type InviteRow = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "standard";
  status: "invited" | "expired";
};

export function PeopleControls({
  people,
  invites,
  projects,
}: {
  people: PersonRow[];
  invites: InviteRow[];
  projects: { id: string; name: string }[];
}) {
  const [showRevoked, setShowRevoked] = useState(false);
  const [kept, setKept] = useState("");
  const visible = useMemo(
    () => people.filter((person) => (showRevoked ? person.status === "revoked" : person.status !== "revoked")),
    [people, showRevoked],
  );

  return (
    <>
      <div className="form-actions" style={{ justifyContent: "flex-start", marginTop: 0 }}>
        <button className="ghost" type="button" onClick={() => setShowRevoked((value) => !value)}>
          {showRevoked ? "Show current people" : "Revoked"}
        </button>
      </div>
      {kept ? (
        <p className="action-done" role="status">
          {kept}
        </p>
      ) : null}
      <section className="card people-board">
        {visible.length === 0 ? <p className="hint">{showRevoked ? "No revoked people." : "No people yet."}</p> : null}
        {visible.map((person) => (
          <div key={person.email} className="person-card person-row">
            <div>
              <strong>{person.name || person.email}</strong>
              <p className="hint">
                {person.email} · {person.role === "standard" ? "Standard user" : "Admin"} · {statusLabel(person.status as PersonStatus)}
                {person.heldBy === "vendor" ? " · CoopAI" : ""}
              </p>
              {person.status === "active" ? (
                <>
                  <ActionForm label="Save role" action={changePersonRoleNow}>
                    <input type="hidden" name="email" value={person.email} />
                    <label className="entry">
                      <span>Role</span>
                      <select name="role" defaultValue={person.role}>
                        <option value="admin">Admin</option>
                        <option value="standard">Standard user</option>
                      </select>
                    </label>
                  </ActionForm>
                  {person.role === "standard" ? (
                    <ActionForm label="Save projects" action={assignPersonProjectsNow}>
                      <input type="hidden" name="email" value={person.email} />
                      <fieldset className="entry">
                        <legend>Projects</legend>
                        {projects.map((project) => (
                          <label key={project.id} className="entry check">
                            <input type="checkbox" name="projectId" value={project.id} defaultChecked={person.projectIds.includes(project.id)} />
                            <span>{project.name}</span>
                          </label>
                        ))}
                      </fieldset>
                    </ActionForm>
                  ) : null}
                </>
              ) : null}
            </div>
            <div className="form-actions person-actions">
            {person.status === "active" ? (
              <>
                <ActionButton
                  label="Suspend"
                  confirmLabel="Suspend this person? They lose access until restored."
                  doneLabel="Suspended"
                  action={suspendPersonNow}
                  fields={{ email: person.email }}
                  onKept={setKept}
                />
                <ActionButton
                  label="Revoke"
                  confirmLabel="Revoke this person? They need a new invite to return."
                  doneLabel="Revoked"
                  action={revokePersonNow}
                  fields={{ email: person.email }}
                  onKept={setKept}
                />
              </>
            ) : null}
            {person.status === "suspended" ? (
              <>
                {person.heldBy === "vendor" ? <p className="hint">CoopAI suspended this person.</p> : null}
                {person.heldBy === "vendor" ? null : (
                  <ActionButton label="Restore" doneLabel="Restored" action={restorePersonNow} fields={{ email: person.email }} onKept={setKept} />
                )}
                {person.heldBy === "vendor" ? null : (
                  <ActionButton
                    label="Revoke"
                    confirmLabel="Revoke this person? They need a new invite to return."
                    doneLabel="Revoked"
                    action={revokePersonNow}
                    fields={{ email: person.email }}
                    onKept={setKept}
                  />
                )}
              </>
            ) : null}
            {person.status === "revoked" && person.heldBy === "vendor" ? <p className="hint">CoopAI revoked this person.</p> : null}
            </div>
          </div>
        ))}
      </section>
      {invites.length > 0 && !showRevoked ? (
        <section className="card invites-card" style={{ marginTop: 16 }}>
          <h2>Invites</h2>
          {invites.map((invite) => (
            <div key={invite.id}>
              <p>
                {invite.name} · {invite.email} · {invite.role === "standard" ? "Standard user" : "Admin"} · {statusLabel(invite.status)}
              </p>
              <div className="form-actions">
                <ActionButton label="Resend" doneLabel="Resend" action={resendPersonInviteNow} fields={{ inviteId: invite.id }} />
                <ActionButton label="Revoke" doneLabel="Revoked" action={revokePersonInviteNow} fields={{ inviteId: invite.id }} onKept={setKept} />
              </div>
            </div>
          ))}
        </section>
      ) : null}
      {showRevoked ? null : (
        <div className="card invite-card" style={{ marginTop: 16 }}>
          <h2>Invite a person</h2>
          <ActionForm label="Save invite" className="primary" action={invitePersonNow}>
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
          </ActionForm>
        </div>
      )}
    </>
  );
}
