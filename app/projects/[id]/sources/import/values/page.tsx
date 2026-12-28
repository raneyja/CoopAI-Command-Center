import Link from "next/link";
import { saveValueMap } from "@/app/import-actions";
import { AddMissingPlaces } from "@/components/AddMissingPlaces";
import { RememberStep } from "@/components/RememberStep";
import { ValueMatch } from "@/components/ValueMatch";
import { missingDoxelPlaces } from "@/lib/doxel-places";
import { missingSchedulePlaces } from "@/lib/schedule-places";
import { meaningLabel, valueRows } from "@/lib/import";
import { comparePlaceNames } from "@/lib/locations";
import { openProject } from "@/lib/project-page";
import type { Meaning } from "@/lib/types";

const MEANINGS: Meaning[] = ["open", "closed", "draft", "unknown"];

export default async function ValuesPage({ params }: { params: Promise<{ id: string }> }) {
  const opened = await openProject((await params).id);
  if (!opened) return null;
  const { project, role } = opened;
  const draft = project.draft;
  if (role === "viewer" || !draft) {
    return (
      <>
        <h1>Match values to this project</h1>
        <p>{role === "viewer" ? "An admin or a member imports a file." : "Upload a file first."}</p>
      </>
    );
  }
  const saved = project.datasets.find((item) => item.name.toLowerCase() === draft.datasetName.toLowerCase()) ?? null;
  const places = valueRows(draft, project, saved, "places");
  const statuses = valueRows(draft, project, saved, "statuses");
  const trades = valueRows(draft, project, saved, "trades");
  const companies = valueRows(draft, project, saved, "companies");
  return (
    <>
      <RememberStep projectId={project.id} step="values" />
      <h1>Match values to this project</h1>
      <p className="step">Step 3 of 3 · Values in your file that this project needs to place</p>
      {draft.preset === "doxel-progress" ? <AddMissingPlaces projectId={project.id} places={missingDoxelPlaces(draft, project)} /> : null}
      {draft.preset === "p6-schedule" ? <AddMissingPlaces projectId={project.id} places={missingSchedulePlaces(draft, project)} /> : null}
      <form action={saveValueMap}>
        <input type="hidden" name="projectId" value={project.id} />
        <ValueMatch
          key={`${project.locations.map((place) => place.id).join(",")}|${places.map((row) => `${row.raw}:${row.resolved}`).join(",")}`}
          projectId={project.id}
          ranks={project.ranks}
          places={project.locations}
          locations={places}
          statuses={statuses}
          trades={trades}
          companies={companies}
          statusChoices={MEANINGS.map((meaning) => ({ value: meaning, label: meaningLabel(meaning) }))}
          tradeChoices={[...project.trades].sort(comparePlaceNames).map((trade) => ({ value: trade, label: trade }))}
          companyChoices={[...project.companies].sort(comparePlaceNames).map((company) => ({ value: company, label: company }))}
        />
        <p className="hint">Unmatched records still import. Their location stays unmatched until you place it.</p>
        <div className="form-actions">
          <Link className="ghost" href={`/projects/${project.id}/sources/import/columns`}>
            Back
          </Link>
          <button className="primary" type="submit">
            Review import
          </button>
        </div>
      </form>
    </>
  );
}
