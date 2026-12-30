import { AddPlaceForm } from "@/components/AddPlaceForm";
import { EditScope } from "@/components/NameEdit";
import { first, Notice } from "@/components/Notice";
import { PlaceTree } from "@/components/PlaceTree";
import { SettingsFrame } from "@/components/SettingsFrame";
import { structureHelp } from "@/lib/locations";
import { openManagedProject } from "@/lib/project-page";

export default async function LocationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const opened = await openManagedProject(id);
  if (!opened) return null;
  const { project, role } = opened;
  const canManage = role === "admin";
  return (
    <SettingsFrame projectId={project.id} projectName={project.name} tab="locations">
      <Notice
        n={first(query.n)}
        name={first(query.name)}
        child={first(query.child)}
        parent={first(query.parent)}
        structure={first(query.structure)}
        added={first(query.added)}
        skipped={first(query.skipped)}
        what={first(query.what)}
      />
      <section className="card">
        <h2>Places</h2>
        <p className="hint">{structureHelp(project.ranks)}</p>
        {canManage ? (
          <AddPlaceForm
            projectId={project.id}
            ranks={project.ranks}
            places={project.locations.map((place) => ({
              id: place.id,
              name: place.name,
              rank: place.rank,
              parentId: place.parentId,
            }))}
          />
        ) : (
          <p>An admin changes the places on this project.</p>
        )}
        <EditScope>
          <PlaceTree projectId={project.id} places={project.locations} readOnly={!canManage} />
        </EditScope>
      </section>
    </SettingsFrame>
  );
}
