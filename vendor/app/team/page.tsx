import Link from "next/link";
import { redirect } from "next/navigation";
import { addTeammateNow, removeTeammateNow } from "@/app/actions";
import { ActionButton, ActionForm } from "@/components/ActionButton";
import { askDoor } from "@/lib/door-client";
import { staffReachable } from "@/lib/session";

export default async function TeamPage() {
  const access = await staffReachable();
  if (access.unreachable) {
    return (
      <main>
        <h1>The customer app cannot be reached.</h1>
      </main>
    );
  }
  if (!access.staff) redirect("/sign-in");
  const team = (await askDoor(access.staff.token, { ask: "team" })) as {
    founder?: boolean;
    operators?: { name: string; email: string }[];
    unreachable?: boolean;
  } | null;
  if (team && "unreachable" in team && team.unreachable) {
    return (
      <main>
        <h1>The customer app cannot be reached.</h1>
      </main>
    );
  }
  const operators = team?.operators ?? [];
  return (
    <main>
      <p className="sub">
        <Link href="/">Customers</Link>
      </p>
      <h1>CoopAI team</h1>
      <section className="card">
        {operators.map((person) => (
          <div key={person.email} className="person">
            <div>
              <strong>{person.name || person.email}</strong>
              <p className="person-meta">{person.email}</p>
            </div>
            <div className="actions">
              {team?.founder ? (
                <ActionButton label="Remove teammate" doneLabel="Removed" action={removeTeammateNow} fields={{ email: person.email }} />
              ) : null}
            </div>
          </div>
        ))}
      </section>
      {team?.founder ? (
        <section className="card">
          <ActionForm label="Add teammate" action={addTeammateNow}>
            <label>
              Name
              <input name="name" required />
            </label>
            <label>
              Email
              <input name="email" type="email" required />
            </label>
          </ActionForm>
        </section>
      ) : (
        <p className="hint">Only the founder can add or remove a teammate.</p>
      )}
    </main>
  );
}
