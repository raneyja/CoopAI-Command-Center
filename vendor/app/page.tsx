import Link from "next/link";
import { redirect } from "next/navigation";
import { createCustomerNow } from "@/app/actions";
import { ActionForm } from "@/components/ActionButton";
import { askDoor } from "@/lib/door-client";
import { currentStaff } from "@/lib/session";

type Customer = {
  id: string;
  name: string;
  subscription: { status: string; seats: number; seatsUsed: number };
};

type Hit = {
  customerId: string;
  customerName: string;
  personName: string;
  email: string;
  status: string;
  role: string;
};

export default async function HomePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const staff = await currentStaff();
  if (!staff) redirect("/sign-in");
  const query = ((await searchParams).q ?? "").trim();
  const listed = (await askDoor(staff, { ask: "customers" })) as { customers?: Customer[] } | null;
  const searched = query ? ((await askDoor(staff, { ask: "search", query })) as { hits?: Hit[] } | null) : null;
  const customers = listed?.customers ?? [];
  const hits = searched?.hits ?? [];

  return (
    <main>
      <div className="top">
        <div>
          <h1>Customers</h1>
          <p className="sub">{staff.email}</p>
        </div>
        <div>
          <Link href="/team">CoopAI team</Link>
          <form method="post" action="/api/sign-out">
            <button type="submit">Sign out</button>
          </form>
        </div>
      </div>
      <form method="get" action="/">
        <label htmlFor="q">Search</label>
        <input id="q" name="q" defaultValue={query} />
        <button type="submit">Search</button>
      </form>
      <section className="card">
        <ActionForm label="Create customer" action={createCustomerNow}>
          <label>
            Customer name
            <input name="name" required />
          </label>
        </ActionForm>
      </section>
      {query ? (
        <section className="card">
          {hits.length === 0 ? <p className="hint">No match.</p> : null}
          {hits.map((hit, index) => (
            <Link key={`${hit.customerId}-${hit.email}-${index}`} className="row" href={`/customers/${hit.customerId}`}>
              <strong>{hit.personName || hit.customerName}</strong>
              <p className="hint">
                {hit.customerName}
                {hit.email ? ` · ${hit.email}` : ""}
                {hit.status ? ` · ${label(hit.status)}` : ""}
                {hit.role ? ` · ${hit.role === "standard" ? "Standard user" : "Admin"}` : ""}
              </p>
            </Link>
          ))}
        </section>
      ) : (
        <section className="card">
          {customers.length === 0 ? <p className="hint">No customers yet.</p> : null}
          {customers.map((customer) => (
            <Link key={customer.id} className="row" href={`/customers/${customer.id}`}>
              <strong>{customer.name}</strong>
              <p className="hint">
                {subscriptionWord(customer.subscription.status)} · {customer.subscription.seatsUsed} of {customer.subscription.seats} seats used
              </p>
            </Link>
          ))}
        </section>
      )}
    </main>
  );
}

function subscriptionWord(status: string) {
  if (status === "suspended") return "Suspended";
  if (status === "ended") return "Ended";
  return "Active";
}

function label(status: string) {
  if (status === "invited") return "Invited";
  if (status === "suspended") return "Suspended";
  if (status === "revoked") return "Revoked";
  if (status === "expired") return "Expired";
  if (status === "active") return "Active";
  return status;
}
