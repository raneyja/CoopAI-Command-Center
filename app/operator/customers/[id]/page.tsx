import { cancelCustomerInvite, resendCustomerInvite } from "@/app/operator-actions";
import { CustomerLogCard } from "@/components/CustomerLogCard";
import { InviteAdminForm } from "@/components/InviteAdminForm";
import { first, Notice } from "@/components/Notice";
import { SubscriptionCard } from "@/components/SubscriptionCard";
import { openOperator } from "@/lib/operator-page";
import { customerLine, subscriptionLine } from "@/lib/operators";
import { operatorCustomer, operatorCustomerLog } from "@/lib/store";

const SUBSCRIPTION_FAILS = new Set(["bad-date", "bad-status", "bad-seats", "seats-cut"]);
const INVITE_FAILS = new Set(["need-person-name", "need-email", "bad-email", "dup-invite", "has-admin", "seats-used"]);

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
  const notice = first(query.n);
  const customer = await operatorCustomer(opened.viewer.stage, opened.viewer, id);
  const log = customer ? await operatorCustomerLog(opened.viewer.stage, opened.viewer, id) : null;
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
      <Notice n={notice} name={first(query.name)} />
      <h1>{customer.name}</h1>
      <p className="sub">
        {customerLine({
          status: customer.subscription.status,
          seatsUsed: customer.seatsUsed,
          seats: customer.subscription.seats,
          people: people.length,
          invites: invites.length,
        })}
      </p>

      <SubscriptionCard
        customerId={customer.id}
        startDate={customer.subscription.startDate}
        endDate={customer.subscription.endDate}
        seats={customer.subscription.seats}
        status={customer.subscription.status}
        line={subscriptionLine(customer.subscription)}
        startOpen={Boolean(notice && SUBSCRIPTION_FAILS.has(notice))}
      />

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
      </section>

      {invites.length > 0 ? (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>Invites</h2>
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
                    <div className="form-actions">
                      <form action={resendCustomerInvite}>
                        <input type="hidden" name="customerId" value={customer.id} />
                        <input type="hidden" name="inviteId" value={invite.id} />
                        <button className="ghost" type="submit">
                          Resend
                        </button>
                      </form>
                      <form action={cancelCustomerInvite}>
                        <input type="hidden" name="customerId" value={customer.id} />
                        <input type="hidden" name="inviteId" value={invite.id} />
                        <button className="ghost" type="submit">
                          Cancel
                        </button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {customer.hasAdmin ? null : <InviteAdminForm customerId={customer.id} startOpen={Boolean(notice && INVITE_FAILS.has(notice))} />}

      <CustomerLogCard lines={log?.lines ?? []} />
    </>
  );
}
