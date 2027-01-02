import { chooseFloorHall } from "@/app/import-actions";
import type { LocationNode } from "@/lib/types";

export function FloorHallAsk({
  projectId,
  asks,
  admin,
}: {
  projectId: string;
  asks: { floor: string; halls: LocationNode[] }[];
  admin: boolean;
}) {
  if (asks.length === 0) return null;
  return (
    <section className="card value-block">
      <h2>Which hall</h2>
      {asks.map((ask) => (
        <form key={ask.floor} action={chooseFloorHall} className="entry">
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="floor" value={ask.floor} />
          <p>
            {ask.floor} sits in more than one hall. Which hall does this file’s {ask.floor} belong to?
          </p>
          {admin ? (
            <>
              <select name="hallId" required aria-label={`Hall for ${ask.floor}`}>
                <option value="">Choose</option>
                {ask.halls.map((hall) => (
                  <option key={hall.id} value={hall.id}>
                    {hall.name}
                  </option>
                ))}
              </select>
              <button className="primary" type="submit">
                Save
              </button>
            </>
          ) : (
            <p>An admin chooses the hall.</p>
          )}
        </form>
      ))}
    </section>
  );
}
