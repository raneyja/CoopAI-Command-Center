import { removePlaceAction, renamePlaceAction } from "@/app/actions";
import type { LocationNode } from "@/lib/types";

export function PlaceTree({ projectId, places }: { projectId: string; places: LocationNode[] }) {
  if (places.length === 0) return <p className="hint">No places yet.</p>;
  return <Branch projectId={projectId} places={places} parentId={null} />;
}

function Branch({
  projectId,
  places,
  parentId,
}: {
  projectId: string;
  places: LocationNode[];
  parentId: string | null;
}) {
  const nodes = places
    .filter((place) => place.parentId === parentId)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  if (nodes.length === 0) return null;
  const className = parentId ? "kids" : "tree";
  return (
    <ul className={className}>
      {nodes.map((place) => {
        const hasChildren = places.some((item) => item.parentId === place.id);
        return (
          <li key={place.id}>
            <div className="place">
              <div className="place-name">
                <strong>{place.name}</strong>
                <span className="rank">{place.rank}</span>
              </div>
              <details className="rename">
                <summary>Rename</summary>
                <form action={renamePlaceAction}>
                  <input type="hidden" name="projectId" value={projectId} />
                  <input type="hidden" name="placeId" value={place.id} />
                  <input name="name" defaultValue={place.name} aria-label={`New name for ${place.name}`} maxLength={80} />
                  <button className="ghost">Save</button>
                </form>
              </details>
              <form action={removePlaceAction}>
                <input type="hidden" name="projectId" value={projectId} />
                <input type="hidden" name="placeId" value={place.id} />
                <button className="ghost">{hasChildren ? "Remove branch" : "Remove"}</button>
              </form>
            </div>
            <Branch projectId={projectId} places={places} parentId={place.id} />
          </li>
        );
      })}
    </ul>
  );
}
