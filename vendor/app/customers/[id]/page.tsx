import Link from "next/link";
import { redirect } from "next/navigation";
import { PeopleActions, SubscriptionActions } from "@/components/CustomerActions";
import { askDoor } from "@/lib/door-client";
import { currentStaff } from "@/lib/session";

type Customer = {
  id: string;
  name: string;
  subscription: { startDate: string; endDate: string; seats: number; status: string; seatsUsed: number };
  projects: { id: string; name: string }[];
  people: { name: string; email: string; role: string; status: string; heldBy: string; projectIds: string[]; projects: string[] }[];
  invites: { id: string; name: string; email: string; role: string; status: string }[];
  log: { who: string; what: string; when: string }[];
};

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const staff = await currentStaff();
  if (!staff) redirect("/sign-in");
  const id = (await params).id;
  const tab = (await searchParams).tab ?? "people";
  const result = (await askDoor(staff, { ask: "customer", id })) as { customer?: Customer } | null;
  const customer = result?.customer;
  if (!customer) {
    return (
      <main>
        <h1>This customer is not here.</h1>
        <p>
          <Link href="/">Customers</Link>
        </p>
      </main>
    );
  }
  const current = tab === "subscription" || tab === "log" ? tab : "people";
  return (
    <main>
      <p className="sub">
        <Link href="/">Customers</Link>
      </p>
      <h1>{customer.name}</h1>
      <div className="tabs">
        <Link className={current === "people" ? "tab on" : "tab"} href={`/customers/${customer.id}?tab=people`}>
          People &amp; access
        </Link>
        <Link className={current === "subscription" ? "tab on" : "tab"} href={`/customers/${customer.id}?tab=subscription`}>
          Subscription
        </Link>
        <Link className={current === "log" ? "tab on" : "tab"} href={`/customers/${customer.id}?tab=log`}>
          Log
        </Link>
      </div>
      {current === "people" ? <PeopleActions customer={customer} /> : null}
      {current === "subscription" ? <SubscriptionActions customer={customer} /> : null}
      {current === "log" ? <Log customer={customer} /> : null}
    </main>
  );
}

function People({ customer }: { customer: Customer }) {
  const current = customer.people.filter((person) => person.status !== "revoked");
  const revoked = customer.people.filter((person) => person.status === "revoked");
  return (
    <>
      <section className="card">
        {current.length === 0 ? <p className="hint">No people yet.</p> : null}
        {current.map((person) => (
          <div key={person.email} className="row">
            <strong>{person.name || person.email}</strong>
            <p className="hint">
              {person.email} · {person.role === "standard" ? "Standard user" : "Admin"} · {statusWord(person.status)}
              {person.heldBy === "vendor" ? " · CoopAI" : ""}
              {person.projects.length ? ` · ${person.projects.join(", ")}` : ""}
            </p>
          </div>
        ))}
      </section>
      {customer.invites.length ? (
        <section className="card">
          <h2>Invites</h2>
          {customer.invites.map((invite) => (
            <div key={invite.id} className="row">
              <strong>{invite.name || invite.email}</strong>
              <p className="hint">
                {invite.email} · {invite.role === "standard" ? "Standard user" : "Admin"} · {statusWord(invite.status)}
              </p>
            </div>
          ))}
        </section>
      ) : null}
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

function Subscription({ customer }: { customer: Customer }) {
  const sub = customer.subscription;
  return (
    <section className="card">
      <p>{sub.status === "suspended" ? "Suspended" : sub.status === "ended" ? "Ended" : "Active"}</p>
      <p className="hint">
        {sub.startDate || "No start date"} to {sub.endDate || "no end date"}
      </p>
      <p className="hint">
        {sub.seatsUsed} of {sub.seats} seats used
      </p>
      <p className="hint">{customer.projects.map((project) => project.name).join(", ") || "No projects"}</p>
    </section>
  );
}

function Log({ customer }: { customer: Customer }) {
  return (
    <section className="card">
      {customer.log.length === 0 ? <p className="hint">No log yet.</p> : null}
      {customer.log.map((line, index) => (
        <div key={`${line.when}-${index}`} className="row">
          <strong>{line.what}</strong>
          <p className="hint">
            {line.who} · {line.when}
          </p>
        </div>
      ))}
    </section>
  );
}

function statusWord(status: string) {
  if (status === "invited") return "Invited";
  if (status === "suspended") return "Suspended";
  if (status === "revoked") return "Revoked";
  if (status === "expired") return "Expired";
  return "Active";
}
