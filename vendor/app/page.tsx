import Link from "next/link";
import { redirect } from "next/navigation";
import { createCustomerNow } from "@/app/actions";
import { ActionForm } from "@/components/ActionButton";
import { askDoor } from "@/lib/door-client";
import { staffReachable } from "@/lib/session";

type Customer = {
  id: string;
  name: string;
  subscription: { status: string; seats: number; seatsUsed: number; endDate: string; noLimit?: boolean };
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
  const access = await staffReachable();
  if (access.unreachable) {
    return (
      <main>
        <h1>The customer app cannot be reached.</h1>
      </main>
    );
  }
  if (!access.staff) redirect("/sign-in");
  const staff = access.staff;
  const query = ((await searchParams).q ?? "").trim();
  const listed = (await askDoor(staff.token, { ask: "customers" })) as { customers?: Customer[]; unreachable?: boolean } | null;
  if (listed && "unreachable" in listed && listed.unreachable) {
    return (
      <main>
        <h1>The customer app cannot be reached.</h1>
      </main>
    );
  }
  const searched = query ? ((await askDoor(staff.token, { ask: "search", query })) as { hits?: Hit[] } | null) : null;
  const customers = listed?.customers ?? [];
  const hits = searched?.hits ?? [];

  return (
    <main>
      <div className="top">
        <div>
          <h1>Customers</h1>
          <p className="sub">{staff.name || staff.email}</p>
        </div>
        <div className="top-actions">
          <Link href="/team">CoopAI team</Link>
          <form method="post" action="/api/sign-out">
            <button className="ghost" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </div>
      <form className="search" method="get" action="/">
        <input id="q" name="q" defaultValue={query} placeholder="Search customers and people" aria-label="Search" />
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
            <Link
              key={`${hit.customerId}-${hit.email}-${index}`}
              className="row-link"
              href={hit.email ? `/customers/${hit.customerId}?tab=people&person=${encodeURIComponent(hit.email)}` : `/customers/${hit.customerId}`}
            >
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
          {customers.length ? (
            <table>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Seats</th>
                  <th>End date</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id}>
                    <td>
                      <Link href={`/customers/${customer.id}`}>{customer.name}</Link>
                    </td>
                    <td>{subscriptionWord(customer.subscription.status)}</td>
                    <td>{seatWord(customer.subscription)}</td>
                    <td>{customer.subscription.endDate || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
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

function seatWord(subscription: { seats: number; seatsUsed: number; noLimit?: boolean }) {
  if (subscription.noLimit) return "No limit";
  return `${subscription.seatsUsed} of ${subscription.seats}`;
}

function label(status: string) {
  if (status === "invited") return "Invited";
  if (status === "suspended") return "Suspended";
  if (status === "revoked") return "Revoked";
  if (status === "expired") return "Expired";
  if (status === "active") return "Active";
  return status;
}
