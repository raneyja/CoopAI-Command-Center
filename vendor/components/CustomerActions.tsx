"use client";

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
  subscription: { startDate: string; endDate: string; seats: number; status: string; seatsUsed: number };
  projects: { id: string; name: string }[];
  people: { name: string; email: string; role: string; status: string; heldBy: string; projectIds: string[]; projects: string[] }[];
  invites: { id: string; name: string; email: string; role: string; status: string }[];
};

export function PeopleActions({ customer }: { customer: Customer }) {
  const [kept, setKept] = useState("");
  const current = customer.people.filter((person) => person.status !== "revoked");
  const revoked = customer.people.filter((person) => person.status === "revoked");
  return (
    <>
      {kept ? <p role="status">{kept}</p> : null}
      <section className="card">
        {current.map((person) => (
          <div key={person.email} className="row">
            <strong>{person.name || person.email}</strong>
            <p className="hint">
              {person.email} · {person.role === "standard" ? "Standard user" : "Admin"} · {word(person.status)}
              {person.heldBy === "vendor" ? " · CoopAI" : ""}
            </p>
            {person.status === "active" ? (
              <>
                <ActionForm label="Save role" action={changeRoleNow}>
                  <input type="hidden" name="id" value={customer.id} />
                  <input type="hidden" name="email" value={person.email} />
                  <label>
                    Role
                    <select name="role" defaultValue={person.role}>
                      <option value="admin">Admin</option>
                      <option value="standard">Standard user</option>
                    </select>
                  </label>
                </ActionForm>
                {person.role === "standard" ? (
                  <ActionForm label="Save projects" action={saveProjectsNow}>
                    <input type="hidden" name="id" value={customer.id} />
                    <input type="hidden" name="email" value={person.email} />
                    {customer.projects.map((project) => (
                      <label key={project.id}>
                        <input type="checkbox" name="projectId" value={project.id} defaultChecked={person.projectIds.includes(project.id)} /> {project.name}
                      </label>
                    ))}
                  </ActionForm>
                ) : null}
                <ActionButton
                  label="Suspend"
                  confirmLabel="Suspend this person? They lose access until restored."
                  doneLabel="Suspended"
                  action={suspendNow}
                  fields={{ id: customer.id, email: person.email }}
                  onKept={setKept}
                />
                <ActionButton
                  label="Revoke"
                  confirmLabel="Revoke this person? They need a new invite to return."
                  doneLabel="Revoked"
                  action={revokeNow}
                  fields={{ id: customer.id, email: person.email }}
                  onKept={setKept}
                />
              </>
            ) : null}
            {person.status === "suspended" ? (
              <>
                {person.heldBy === "vendor" ? <p className="hint">CoopAI suspended this person.</p> : null}
                <ActionButton label="Restore" doneLabel="Restored" action={restoreNow} fields={{ id: customer.id, email: person.email }} onKept={setKept} />
                <ActionButton
                  label="Revoke"
                  confirmLabel="Revoke this person? They need a new invite to return."
                  doneLabel="Revoked"
                  action={revokeNow}
                  fields={{ id: customer.id, email: person.email }}
                  onKept={setKept}
                />
              </>
            ) : null}
          </div>
        ))}
      </section>
      <section className="card">
        <h2>Invites</h2>
        {customer.invites.map((invite) => (
          <div key={invite.id} className="row">
            <strong>{invite.name || invite.email}</strong>
            <p className="hint">
              {invite.email} · {invite.role === "standard" ? "Standard user" : "Admin"} · {word(invite.status)}
            </p>
            <ActionButton label="Resend" doneLabel="Resend" action={resendInviteNow} fields={{ id: customer.id, inviteId: invite.id }} />
            <ActionButton label="Revoke" doneLabel="Revoked" action={revokeInviteNow} fields={{ id: customer.id, inviteId: invite.id }} onKept={setKept} />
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
            <select name="role" defaultValue="standard">
              <option value="admin">Admin</option>
              <option value="standard">Standard user</option>
            </select>
          </label>
        </ActionForm>
      </section>
      {revoked.length ? (
        <section className="card">
          <h2>Revoked</h2>
          {revoked.map((person) => (
            <div key={person.email} className="row">
              <strong>{person.name || person.email}</strong>
              <p className="hint">
                {person.email} · Revoked
                {person.heldBy === "vendor" ? " · CoopAI" : ""}
              </p>
            </div>
          ))}
        </section>
      ) : null}
    </>
  );
}

export function SubscriptionActions({ customer }: { customer: Customer }) {
  const sub = customer.subscription;
  return (
    <section className="card">
      <p className="hint">
        {sub.seatsUsed} of {sub.seats} seats used
      </p>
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
          <input name="seats" defaultValue={String(sub.seats)} />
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
