import { addOperator, removeOperator } from "@/app/operator-actions";
import { first, Notice } from "@/components/Notice";
import { openOperator } from "@/lib/operator-page";
import { listOperators } from "@/lib/store";

export default async function OperatorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const opened = await openOperator();
  if (!opened) return null;
  const query = await searchParams;
  const listed = await listOperators(opened.viewer.stage, opened.viewer);
  const operators = [...(listed?.operators ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  return (
    <>
      <Notice n={first(query.n)} name={first(query.name)} />
      <h1>Operators</h1>
      <p className="sub">People who can manage customer accounts.</p>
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
      {opened.founder ? (
        <form className="card" action={addOperator} style={{ marginTop: 16 }}>
          <h2>Add an operator</h2>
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
              Add operator
            </button>
          </div>
        </form>
      ) : null}
    </>
  );
}
