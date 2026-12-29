import Link from "next/link";
import { NewCustomerForm } from "@/components/NewCustomerForm";
import { first, Notice } from "@/components/Notice";
import { openOperator } from "@/lib/operator-page";
import { seatWord, statusLabel } from "@/lib/operators";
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
  const notice = first(query.n);

  return (
    <>
      <Notice n={notice} name={first(query.name)} />
      <div className="page-head">
        <div>
          <h1>Customers</h1>
          <p className="sub">Company, subscription, seats, and people.</p>
        </div>
        <NewCustomerForm startOpen={notice === "need-company-name"} />
      </div>
      {customers.length === 0 ? <p className="hint">No customers yet.</p> : null}
      <ul className="project-list">
        {customers.map((customer) => (
          <li key={customer.id}>
            <Link className="project-row" href={`/operator/customers/${customer.id}`}>
              <strong>{customer.name}</strong>
              <span>
                {statusLabel(customer.subscription.status)} · {seatWord(customer.subscription.seats)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
