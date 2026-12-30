import Link from "next/link";
import { redirect } from "next/navigation";
import { PeopleActions, SubscriptionActions } from "@/components/CustomerActions";
import { askDoor } from "@/lib/door-client";
import { staffReachable } from "@/lib/session";

type Customer = {
  id: string;
  name: string;
  subscription: { startDate: string; endDate: string; seats: number; status: string; seatsUsed: number; noLimit?: boolean };
  projects: { id: string; name: string }[];
  people: { name: string; email: string; role: string; status: string; heldBy: string; projectIds: string[]; projects: string[] }[];
  invites: { id: string; name: string; email: string; role: string; status: string }[];
  log: { who: string; what: string; when: string; at?: string; targetEmail?: string }[];
};

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; person?: string; revoked?: string }>;
}) {
  const access = await staffReachable();
  if (access.unreachable) {
    return (
      <main>
        <h1>The customer app cannot be reached.</h1>
      </main>
    );
  }
  if (!access.staff) redirect("/sign-in");
  const id = (await params).id;
  const query = await searchParams;
  const tab = query.tab ?? "people";
  const result = (await askDoor(access.staff.token, { ask: "customer", id })) as { customer?: Customer; unreachable?: boolean } | null;
  if (result && "unreachable" in result && result.unreachable) {
    return (
      <main>
        <h1>The customer app cannot be reached.</h1>
      </main>
    );
  }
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
      {current === "people" ? <PeopleActions customer={customer} person={query.person ?? ""} revoked={query.revoked === "1"} /> : null}
      {current === "subscription" ? <SubscriptionActions customer={customer} /> : null}
      {current === "log" ? <Log customer={customer} /> : null}
    </main>
  );
}

function Log({ customer }: { customer: Customer }) {
  return (
    <section className="card">
      {customer.log.length === 0 ? <p className="hint">No log yet.</p> : null}
      {customer.log.map((line, index) => (
        <div key={`${line.when}-${index}`} className="person">
          <div>
            <strong>{line.what}</strong>
            <p className="person-meta">
              {line.who}
              {line.targetEmail ? ` · ${line.targetEmail}` : ""}
              {` · ${localTime(line.at || line.when)}`}
            </p>
          </div>
        </div>
      ))}
    </section>
  );
}

function localTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}
