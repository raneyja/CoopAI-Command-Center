import { removeOperator } from "@/app/operator-actions";
import { AddOperatorForm } from "@/components/AddOperatorForm";
import { first, Notice } from "@/components/Notice";
import { openOperator } from "@/lib/operator-page";
import { listOperators } from "@/lib/store";

const ADD_FAILS = new Set(["need-person-name", "need-email", "bad-email", "dup-operator"]);

export default async function OperatorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const opened = await openOperator();
  if (!opened) return null;
  const query = await searchParams;
  const notice = first(query.n);
  const listed = await listOperators(opened.viewer.stage, opened.viewer);
  const operators = [...(listed?.operators ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  return (
    <>
      <Notice n={notice} name={first(query.name)} />
      <div className="page-head">
        <div>
          <h1>Operators</h1>
          <p className="sub">People who can manage customer accounts.</p>
        </div>
        {opened.founder ? <AddOperatorForm startOpen={Boolean(notice && ADD_FAILS.has(notice))} /> : null}
      </div>
      <section className="card">
        <table className="sheet">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              {opened.founder ? <th></th> : null}
            </tr>
          </thead>
          <tbody>
            {operators.map((operator) => (
              <tr key={`${operator.sub}-${operator.email}`}>
                <td>{operator.name || operator.email}</td>
                <td>{operator.email}</td>
                {opened.founder ? (
                  <td>
                    {operator.email === opened.viewer.email || operator.sub === opened.viewer.sub ? null : (
                      <form action={removeOperator}>
                        <input type="hidden" name="email" value={operator.email} />
                        <button className="ghost" type="submit">
                          Remove
                        </button>
                      </form>
                    )}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
