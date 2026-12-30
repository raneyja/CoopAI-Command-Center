import Link from "next/link";
import { redirect } from "next/navigation";
import { addTeammateNow, removeTeammateNow } from "@/app/actions";
import { ActionButton, ActionForm } from "@/components/ActionButton";
import { askDoor } from "@/lib/door-client";
import { currentStaff } from "@/lib/session";

export default async function TeamPage() {
  const staff = await currentStaff();
  if (!staff) redirect("/sign-in");
  const team = (await askDoor(staff, { ask: "team" })) as {
    founder?: boolean;
    operators?: { name: string; email: string }[];
  } | null;
  const operators = team?.operators ?? [];
  return (
    <main>
      <p className="sub">
        <Link href="/">Customers</Link>
      </p>
      <h1>CoopAI team</h1>
      <section className="card">
        {operators.map((person) => (
          <div key={person.email} className="row">
            <strong>{person.name || person.email}</strong>
            <p className="hint">{person.email}</p>
            {team?.founder ? (
              <ActionButton label="Remove teammate" doneLabel="Remove teammate" action={removeTeammateNow} fields={{ email: person.email }} />
            ) : null}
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
