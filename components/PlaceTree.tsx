import { removePlaceAction, renamePlaceAction } from "@/app/actions";
import { NameEdit } from "@/components/NameEdit";
import type { LocationNode } from "@/lib/types";

export function PlaceTree({
  projectId,
  places,
  readOnly = false,
}: {
  projectId: string;
  places: LocationNode[];
  readOnly?: boolean;
}) {
  if (places.length === 0) return <p className="hint">No places yet.</p>;
  return <Branch projectId={projectId} places={places} parentId={null} readOnly={readOnly} />;
}

function Branch({
  projectId,
  places,
  parentId,
  readOnly,
}: {
  projectId: string;
  places: LocationNode[];
  parentId: string | null;
  readOnly: boolean;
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
            <div className="place" tabIndex={readOnly ? undefined : 0}>
              <NameEdit
                id={place.id}
                name={place.name}
                action={renamePlaceAction}
                fields={{ projectId, placeId: place.id }}
                canEdit={!readOnly}
                label={<span className="rank">{place.rank}</span>}
              />
              {readOnly ? null : (
                <form action={removePlaceAction}>
                  <input type="hidden" name="projectId" value={projectId} />
                  <input type="hidden" name="placeId" value={place.id} />
                  <button className="ghost">{hasChildren ? "Remove branch" : "Remove"}</button>
                </form>
              )}
            </div>
            <Branch projectId={projectId} places={places} parentId={place.id} readOnly={readOnly} />
          </li>
        );
      })}
    </ul>
  );
}
