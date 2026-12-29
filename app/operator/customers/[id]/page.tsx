import { inviteCustomerAdmin, resendCustomerInvite, saveSubscription } from "@/app/operator-actions";
import { first, Notice } from "@/components/Notice";
import { statusLabel } from "@/lib/operators";
import { openOperator } from "@/lib/operator-page";
import { operatorCustomer } from "@/lib/store";

export default async function OperatorCustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const opened = await openOperator();
  if (!opened) return null;
  const { id } = await params;
  const query = await searchParams;
  const customer = await operatorCustomer(opened.viewer.stage, opened.viewer, id);
  if (!customer) {
    return (
      <>
        <h1>That customer is not here.</h1>
      </>
    );
  }
  const people = [...customer.people].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const invites = [...customer.invites].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  return (
    <>
      <Notice n={first(query.n)} name={first(query.name)} />
      <h1>{customer.name}</h1>
      <p className="sub">
        {statusLabel(customer.subscription.status)}
        {customer.subscription.seats === 1 ? " · 1 seat" : ` · ${customer.subscription.seats} seats`}
      </p>

      <form className="card" action={saveSubscription}>
        <h2>Subscription</h2>
        <input type="hidden" name="customerId" value={customer.id} />
        <label className="entry">
          <span>Start date</span>
          <input type="date" name="startDate" defaultValue={customer.subscription.startDate} />
        </label>
        <label className="entry">
          <span>End date</span>
          <input type="date" name="endDate" defaultValue={customer.subscription.endDate} />
        </label>
        <label className="entry">
          <span>Seats</span>
          <input type="number" name="seats" min={0} step={1} defaultValue={customer.subscription.seats} required />
        </label>
        <label className="entry">
          <span>Status</span>
          <select name="status" defaultValue={customer.subscription.status}>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="ended">Ended</option>
          </select>
        </label>
        <div className="form-actions">
          <button className="primary" type="submit">
            Save subscription
          </button>
        </div>
      </form>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>Seats</h2>
        <p>{customer.subscription.seats === 1 ? "1 seat" : `${customer.subscription.seats} seats`}</p>
        <p className="hint">
          {people.length === 1 ? "1 person" : `${people.length} people`}
          {invites.length === 1 ? " · 1 invite" : ` · ${invites.length} invites`}
        </p>
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>People</h2>
        {people.length === 0 ? <p className="hint">No people yet.</p> : null}
        {people.length > 0 ? (
          <table className="sheet">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={`${person.sub}-${person.email}`}>
                  <td>{person.name || person.email}</td>
                  <td>{person.email}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {invites.length > 0 ? (
          <>
            <h2 style={{ marginTop: 18 }}>Invites</h2>
            <table className="sheet">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {invites.map((invite) => (
                  <tr key={invite.id}>
                    <td>{invite.name}</td>
                    <td>{invite.email}</td>
                    <td>
                      <form action={resendCustomerInvite}>
                        <input type="hidden" name="customerId" value={customer.id} />
                        <input type="hidden" name="inviteId" value={invite.id} />
                        <button className="ghost" type="submit">
                          Resend
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}
      </section>

      {customer.hasAdmin ? null : (
        <form className="card" action={inviteCustomerAdmin} style={{ marginTop: 16 }}>
          <h2>Invite an admin</h2>
          <input type="hidden" name="customerId" value={customer.id} />
          <label className="entry">
            <span>Name</span>
            <input name="name" required maxLength={80} autoComplete="off" />
          </label>
          <label className="entry">
            <span>Email</span>
            <input name="email" type="email" required maxLength={120} autoComplete="off" />
          </label>
          <div className="form-actions">
            <button className="primary" type="submit">
              Save invite
            </button>
          </div>
        </form>
      )}
    </>
  );
}
