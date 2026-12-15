import { AddPlaceForm } from "@/components/AddPlaceForm";
import { first, Notice } from "@/components/Notice";
import { PlaceTree } from "@/components/PlaceTree";
import { SettingsFrame } from "@/components/SettingsFrame";
import { structureHelp } from "@/lib/locations";
import { requireProject } from "@/lib/project-page";

export default async function LocationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const project = await requireProject(id);
  if (!project) return null;
  return (
    <SettingsFrame projectId={project.id} projectName={project.name} tab="locations">
      <Notice
        n={first(query.n)}
        name={first(query.name)}
        child={first(query.child)}
        parent={first(query.parent)}
        structure={first(query.structure)}
      />
      <section className="card">
        <h2>Places</h2>
        <p className="hint">{structureHelp(project.ranks)}</p>
        <AddPlaceForm
          projectId={project.id}
          ranks={project.ranks}
          places={project.locations.map((place) => ({ id: place.id, name: place.name, rank: place.rank }))}
        />
        <PlaceTree projectId={project.id} places={project.locations} />
      </section>
    </SettingsFrame>
  );
}
