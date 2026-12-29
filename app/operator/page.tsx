import Link from "next/link";
import { createCustomer } from "@/app/operator-actions";
import { first, Notice } from "@/components/Notice";
import { statusLabel } from "@/lib/operators";
import { openOperator } from "@/lib/operator-page";
import { listOperatorCustomers } from "@/lib/store";

export default async function OperatorCustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const opened = await openOperator();
  if (!opened) return null;
  const query = await searchParams;
  const customers = (await listOperatorCustomers(opened.viewer.stage, opened.viewer)) ?? [];

  return (
    <>
      <Notice n={first(query.n)} name={first(query.name)} />
      <div className="projects-head">
        <h1>Customers</h1>
      </div>
      <p className="sub">Company, subscription, seats, and people.</p>
      {customers.length === 0 ? <p className="hint">No customers yet.</p> : null}
      <ul className="project-list">
        {customers.map((customer) => (
          <li key={customer.id}>
            <Link className="project-row" href={`/operator/customers/${customer.id}`}>
              <strong>{customer.name}</strong>
              <span>
                {statusLabel(customer.subscription.status)}
                {customer.subscription.seats === 1 ? " · 1 seat" : ` · ${customer.subscription.seats} seats`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <form className="card" action={createCustomer} style={{ marginTop: 24 }}>
        <h2>New customer</h2>
        <label className="entry">
          <span>Company name</span>
          <input name="name" required maxLength={80} autoComplete="off" />
        </label>
        <div className="form-actions">
          <button className="primary" type="submit">
            Create customer
          </button>
        </div>
      </form>
    </>
  );
}
