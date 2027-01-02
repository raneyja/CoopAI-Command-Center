import Link from "next/link";
import { saveValueMap } from "@/app/import-actions";
import { AddMissingPlaces } from "@/components/AddMissingPlaces";
import { ImportSaveButton, ImportSaveForm } from "@/components/ImportSave";
import { first, Notice } from "@/components/Notice";
import { noticeText } from "@/lib/notices";
import { RememberStep } from "@/components/RememberStep";
import { ValueMatch } from "@/components/ValueMatch";
import { meaningLabel, valueRows } from "@/lib/import";
import { comparePlaceNames } from "@/lib/locations";
import { missingValues, placeGap } from "@/lib/missing-values";
import { ambiguousDoxelFloors, needsConfirmPlaces } from "@/lib/place-setup";
import { FloorHallAsk } from "@/components/FloorHallAsk";
import { reviewSuggestions } from "@/lib/name-review";
import { NameSuggestions } from "@/components/NameSuggestions";
import { openManagedProject } from "@/lib/project-page";
import type { Meaning } from "@/lib/types";

const MEANINGS: Meaning[] = ["open", "closed", "draft", "unknown"];

export default async function ValuesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const opened = await openManagedProject((await params).id);
  if (!opened) return null;
  const { project, role, viewer } = opened;
  const query = await searchParams;
  const draft = project.draft;
  if (role === "viewer" || !draft) {
    return (
      <>
        <h1>Match values to this project</h1>
        <Notice n={first(query.n)} name={first(query.name)} />
        <p>{role === "viewer" ? "An admin or a member imports a file." : "Upload a file first."}</p>
      </>
    );
  }
  if (needsConfirmPlaces(project)) {
    return (
      <>
        <h1>Match values to this project</h1>
        <p>Confirm the places first.</p>
        <Link href={`/projects/${project.id}/sources/import/places`}>Confirm places</Link>
      </>
    );
  }
  const suggestions = await reviewSuggestions(viewer.stage, viewer, project);
  const saved = project.datasets.find((item) => item.name.toLowerCase() === draft.datasetName.toLowerCase()) ?? null;
  const places = valueRows(draft, project, saved, "places").map((row) => ({
    ...row,
    gap: row.needs ? placeGap(row.raw, project, draft) : "",
  }));
  const statuses = valueRows(draft, project, saved, "statuses");
  const trades = valueRows(draft, project, saved, "trades");
  const companies = valueRows(draft, project, saved, "companies");
  const fail = noticeText({
    n: first(query.n),
    name: first(query.name),
    added: first(query.added),
    skipped: first(query.skipped),
    what: first(query.what),
  });
  const addFail = ["short-name", "too-many", "too-many-names", "need-place-choice", "need-place-name", "admin-only"].includes(first(query.n) ?? "");
  const saveFail = fail && first(query.n) !== "added" ? fail : "";
  return (
    <>
      <RememberStep projectId={project.id} step="values" />
      <h1>Match values to this project</h1>
      <p className="step">Step 3 of 3 · Values in your file that this project needs to place</p>
      {saveFail ? null : (
        <Notice
          n={first(query.n)}
          name={first(query.name)}
          added={first(query.added)}
          skipped={first(query.skipped)}
          what={first(query.what)}
        />
      )}
      <NameSuggestions projectId={project.id} suggestions={suggestions} canDecide={role === "admin"} />
      <FloorHallAsk projectId={project.id} asks={ambiguousDoxelFloors(draft, project)} admin={role === "admin"} />
      <AddMissingPlaces
        projectId={project.id}
        values={missingValues(draft, project)}
        ranks={project.ranks}
        places={project.locations}
        admin={role === "admin"}
        fileName={draft.fileName}
        error={addFail ? saveFail : ""}
      />
      <ImportSaveForm kind="matches" action={saveValueMap} fileName={draft.fileName} error={addFail ? "" : saveFail}>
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
          <ImportSaveButton>Review import</ImportSaveButton>
        </div>
      </ImportSaveForm>
    </>
  );
}
