import Link from "next/link";
import { first, Notice } from "@/components/Notice";
import { noticeText } from "@/lib/notices";
import { RememberStep } from "@/components/RememberStep";
import { ConfirmPlaces } from "@/components/ConfirmPlaces";
import { laterConfirmStart, laterPlaceChanges, needsConfirmPlaces, placesInUse, scheduleNames } from "@/lib/place-setup";
import { askPlaceTree } from "@/lib/place-recommend";
import { openManagedProjectRows } from "@/lib/project-page";
import { projectFor, savePlaceRecommend } from "@/lib/store";

export default async function PlacesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const opened = await openManagedProjectRows(id);
  if (!opened) return null;
  const { project, role, viewer } = opened;
  const draft = project.draft;
  if (role === "viewer" || !draft) {
    return (
      <>
        <h1>Confirm places</h1>
        <Notice n={first(query.n)} name={first(query.name)} />
        <p>{role === "viewer" ? "An admin or a member imports a file." : "Upload a file first."}</p>
        <Link href={`/projects/${project.id}/sources`}>Back to sources</Link>
      </>
    );
  }
  if (!needsConfirmPlaces(project) && !(project.treeFromSchedule && draft.preset === "p6-schedule")) {
    return (
      <>
        <h1>Confirm places</h1>
        <p>This import does not need a new tree.</p>
        <Link href={`/projects/${project.id}/sources/import/values`}>Match values</Link>
      </>
    );
  }
  if (!process.env.OPENAI_API_KEY) {
    return (
      <>
        <h1>Confirm places</h1>
        <p>The model credential is needed.</p>
        <Link href={`/projects/${project.id}/sources/import/columns`}>Back</Link>
      </>
    );
  }
  if (!draft.placeRecommend) {
    await savePlaceRecommend(viewer.stage, viewer, project.id, await askPlaceTree(project));
  }
  const fresh = (await projectFor(viewer.stage, project.id, viewer)) ?? project;
  const recommend = fresh.draft?.placeRecommend;
  const names = fresh.draft ? scheduleNames(fresh.draft) : [];
  const fail = noticeText({ n: first(query.n), name: first(query.name) });
  if (recommend?.needKey) {
    return (
      <>
        <h1>Confirm places</h1>
        <p>The model credential is needed.</p>
        <Link href={`/projects/${fresh.id}/sources/import/columns`}>Back</Link>
      </>
    );
  }
  if (!recommend || recommend.failed || recommend.places.length === 0) {
    return (
      <>
        <h1>Confirm places</h1>
        <p>The schedule’s places could not be recommended.</p>
        <Link href={`/projects/${fresh.id}/sources/import/columns`}>Back</Link>
      </>
    );
  }
  const start = fresh.treeFromSchedule ? laterConfirmStart(fresh.locations, recommend.places) : recommend.places;
  const later = fresh.treeFromSchedule ? laterPlaceChanges(fresh.locations, recommend.places) : null;
  return (
    <>
      <RememberStep projectId={fresh.id} step="places" />
      <h1>Confirm places</h1>
      <p className="step">
        {fresh.draft?.datasetName} · {fresh.ranks.join(" → ")}
      </p>
      <Notice n={first(query.n)} name={first(query.name)} />
      <section className="card">
        <ConfirmPlaces
          projectId={fresh.id}
          ranks={fresh.ranks}
          names={names}
          start={start}
          later={later}
          currentIds={fresh.locations.map((place) => place.id)}
          usedIds={[...placesInUse(fresh)]}
          canConfirm={role === "admin"}
          fileName={fresh.draft?.fileName ?? ""}
          error={fail}
        />
        <div className="form-actions">
          <Link className="ghost" href={`/projects/${fresh.id}/sources/import/columns`}>
            Back
          </Link>
        </div>
      </section>
    </>
  );
}
