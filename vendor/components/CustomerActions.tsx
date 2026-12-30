"use client";

import Link from "next/link";
import { useState } from "react";
import {
  changeRoleNow,
  inviteNow,
  resendInviteNow,
  restoreNow,
  revokeInviteNow,
  revokeNow,
  saveProjectsNow,
  saveSubscriptionNow,
  suspendNow,
} from "@/app/actions";
import { ActionButton, ActionForm } from "@/components/ActionButton";

type Customer = {
  id: string;
  subscription: { startDate: string; endDate: string; seats: number; status: string; seatsUsed: number; noLimit?: boolean };
  projects: { id: string; name: string }[];
  people: { name: string; email: string; role: string; status: string; heldBy: string; projectIds: string[]; projects: string[] }[];
  invites: { id: string; name: string; email: string; role: string; status: string }[];
};

export function PeopleActions({ customer, person, revoked }: { customer: Customer; person: string; revoked: boolean }) {
  const [kept, setKept] = useState("");
  const current = customer.people.filter((item) => (revoked ? item.status === "revoked" : item.status !== "revoked"));
  return (
    <>
      {kept ? <p role="status">{kept}</p> : null}
      <p>
        <Link href={revoked ? `/customers/${customer.id}?tab=people` : `/customers/${customer.id}?tab=people&revoked=1`}>
          {revoked ? "Show current people" : "Revoked"}
        </Link>
      </p>
      <section className="card">
        {current.length === 0 ? <p className="hint">{revoked ? "No revoked people." : "No people yet."}</p> : null}
        {current.map((item) => (
          <div key={item.email} className={person && person === item.email ? "person on" : "person"} id={item.email}>
            <div>
              <strong>{item.name || item.email}</strong>
              <p className="person-meta">
                {item.email} · {item.role === "standard" ? "Standard user" : "Admin"} · {word(item.status)}
                {item.heldBy === "vendor" ? " · CoopAI" : ""}
                {item.projects.length ? ` · ${item.projects.join(", ")}` : ""}
              </p>
              {item.status === "active" && item.role === "standard" ? (
                <ActionForm label="Save projects" action={saveProjectsNow}>
                  <input type="hidden" name="id" value={customer.id} />
                  <input type="hidden" name="email" value={item.email} />
                  {customer.projects.map((project) => (
                    <label key={project.id}>
                      <input type="checkbox" name="projectId" value={project.id} defaultChecked={item.projectIds.includes(project.id)} /> {project.name}
                    </label>
                  ))}
                </ActionForm>
              ) : null}
              {item.status === "suspended" && item.heldBy === "vendor" ? <p className="hint">CoopAI suspended this person.</p> : null}
            </div>
            <div className="actions">
              {item.status === "active" ? (
                <>
                  <ActionForm label="Save role" action={changeRoleNow}>
                    <input type="hidden" name="id" value={customer.id} />
                    <input type="hidden" name="email" value={item.email} />
                    <select name="role" defaultValue={item.role} aria-label="Role">
                      <option value="admin">Admin</option>
                      <option value="standard">Standard user</option>
                    </select>
                  </ActionForm>
                  <ActionButton
                    label="Suspend"
                    confirmLabel="Suspend this person? They lose access until restored."
                    doneLabel="Suspended"
                    action={suspendNow}
                    fields={{ id: customer.id, email: item.email }}
                    onKept={setKept}
                  />
                  <ActionButton
                    label="Revoke"
                    confirmLabel="Revoke this person? They need a new invite to return."
                    doneLabel="Revoked"
                    action={revokeNow}
                    fields={{ id: customer.id, email: item.email }}
                    onKept={setKept}
                  />
                </>
              ) : null}
              {item.status === "suspended" ? (
                <>
                  <ActionButton label="Restore" doneLabel="Restored" action={restoreNow} fields={{ id: customer.id, email: item.email }} onKept={setKept} />
                  <ActionButton
                    label="Revoke"
                    confirmLabel="Revoke this person? They need a new invite to return."
                    doneLabel="Revoked"
                    action={revokeNow}
                    fields={{ id: customer.id, email: item.email }}
                    onKept={setKept}
                  />
                </>
              ) : null}
            </div>
          </div>
        ))}
      </section>
      {revoked ? null : (
        <section className="card">
          <h2>Invites</h2>
          {customer.invites.map((invite) => (
            <div key={invite.id} className="person">
              <div>
                <strong>{invite.name || invite.email}</strong>
                <p className="person-meta">
                  {invite.email} · {invite.role === "standard" ? "Standard user" : "Admin"} · {word(invite.status)}
                </p>
              </div>
              <div className="actions">
                <ActionButton label="Resend" doneLabel="Resent" action={resendInviteNow} fields={{ id: customer.id, inviteId: invite.id }} />
                <ActionButton label="Revoke" doneLabel="Revoked" action={revokeInviteNow} fields={{ id: customer.id, inviteId: invite.id }} onKept={setKept} />
              </div>
            </div>
          ))}
          <ActionForm label="Send invite" action={inviteNow}>
            <input type="hidden" name="id" value={customer.id} />
            <label>
              Name
              <input name="name" required />
            </label>
            <label>
              Email
              <input name="email" type="email" required />
            </label>
            <label>
              Role
              <select name="role" defaultValue="admin">
                <option value="admin">Admin</option>
                <option value="standard">Standard user</option>
              </select>
            </label>
          </ActionForm>
        </section>
      )}
    </>
  );
}

export function SubscriptionActions({ customer }: { customer: Customer }) {
  const sub = customer.subscription;
  return (
    <section className="card">
      <p className="hint">{sub.noLimit ? "No limit" : `${sub.seatsUsed} of ${sub.seats} seats used`}</p>
      <ActionForm label="Save subscription" action={saveSubscriptionNow}>
        <input type="hidden" name="id" value={customer.id} />
        <label>
          Start date
          <input name="startDate" type="date" defaultValue={sub.startDate} />
        </label>
        <label>
          End date
          <input name="endDate" type="date" defaultValue={sub.endDate} />
        </label>
        <label>
          Seats
          <input name="seats" defaultValue={sub.noLimit ? "" : String(sub.seats)} />
        </label>
        <label>
          Status
          <select name="status" defaultValue={sub.status}>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="ended">Ended</option>
          </select>
        </label>
      </ActionForm>
    </section>
  );
}

function word(status: string) {
  if (status === "invited") return "Invited";
  if (status === "suspended") return "Suspended";
  if (status === "revoked") return "Revoked";
  if (status === "expired") return "Expired";
  return "Active";
}
