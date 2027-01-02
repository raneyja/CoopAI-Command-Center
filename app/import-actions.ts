"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { columnGate, columnsFor, datasetName, isDateOrder, latestReportDate, unresolvedValues } from "@/lib/import";
import { failQuery } from "@/lib/notices";
import { asPreset } from "@/lib/presets";
import { dateFromFileName, readTable } from "@/lib/sheet";
import {
  acceptImport,
  beginImport,
  cancelImport,
  confirmPlaceTree,
  decideNameMatch,
  matchCurrentPlaces,
  projectShell,
  rememberImportStep,
  removeDataset,
  roleForProject,
  saveColumns,
  saveFloorHall,
  saveImportSetup,
  addMissingQualityPlaces,
  addMissingValues as addMissingValueRecords,
  saveMatchRecord,
  saveValues,
} from "@/lib/store";
import { needsConfirmPlaces } from "@/lib/place-setup";
import type { RecommendedPlace } from "@/lib/place-setup";
import { mayImport } from "@/lib/roles";
import type { ConfirmedValue } from "@/lib/missing-values";
import type { ColumnChoice, Fail, ImportDraft } from "@/lib/types";
import { currentViewer } from "@/lib/viewer";

export async function uploadFile(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/sources/import`;
  const viewer = await requireViewer(back);
  const file = formData.get("file");
  const presetHint = asPreset(String(formData.get("preset") ?? ""));
  const again = `${back}?kind=${presetHint || "other"}`;
  const gate = mayImport(await roleForProject(viewer.stage, viewer, id));
  if (!gate.ok) redirect(`${again}&${failQuery(gate)}`);
  if (!(file instanceof File)) redirect(`${again}&${failQuery({ ok: false, code: "bad-file" })}`);
  const order = String(formData.get("dateOrder") ?? "");
  if (!isDateOrder(order)) redirect(`${again}&${failQuery({ ok: false, code: "bad-order" })}`);
  const named = datasetName(String(formData.get("datasetName") ?? ""));
  if (!named.ok) redirect(`${again}&${failQuery(named)}`);
  const bytes = Buffer.from(await file.arrayBuffer());
  const project = (await projectShell(viewer.stage, id, viewer));
  const saved = project?.datasets.find((item) => item.name.toLowerCase() === named.name.toLowerCase()) ?? null;
  const preset = asPreset(String(formData.get("preset") ?? "")) || saved?.preset || "";
  if (preset === "cxalloy-issues" && !saved) redirect(`${again}&${failQuery({ ok: false, code: "bad-file" })}`);
  const table = readTable(file.name, bytes, order, preset === "acc-issues" ? "Issues" : "");
  if ("code" in table) redirect(`${again}&${failQuery({ ok: false, code: table.code })}`);
  const result = (await beginImport(viewer.stage, viewer, id, {
    datasetName: named.name,
    preset,
    fileName: file.name,
    sheetName: table.sheetName,
    exportDate:
      preset === "p6-schedule"
        ? table.exportDate || dateFromFileName(file.name, order)
        : preset === "doxel-progress"
          ? latestReportDate({ headers: table.headers, rows: table.rows, columns: columnsFor(table.headers, saved, preset), dateOrder: order } as ImportDraft) || dateFromFileName(file.name, order)
          : dateFromFileName(file.name, order),
    dateOrder: order,
    headers: table.headers,
    rows: table.rows,
    columns: columnsFor(table.headers, saved, preset),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  }));
  revalidatePath("/", "layout");
  if (!result.ok && result.code === "rejected-file") {
    const again = (await projectShell(viewer.stage, id, viewer));
    const dataset = again?.datasets.find((item) => item.name.toLowerCase() === named.name.toLowerCase());
    if (dataset) redirect(`/projects/${id}/sources/${dataset.id}/history?${failQuery(result)}`);
  }
  if (!result.ok) redirect(`${again}&${failQuery(result)}`);
  redirect(back);
}

export async function continueImport(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/sources/import`;
  const viewer = await requireViewer(back);
  const result = (await saveImportSetup(viewer.stage, viewer, id, {
    exportDate: String(formData.get("exportDate") ?? ""),
    dateOrder: String(formData.get("dateOrder") ?? ""),
  }));
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  const project = (await projectShell(viewer.stage, id, viewer));
  const draft = project?.draft;
  if (!project || !draft) redirect(`${back}?${failQuery({ ok: false, code: "missing-import" })}`);
  const saved = project.datasets.find((item) => item.name.toLowerCase() === draft.datasetName.toLowerCase()) ?? null;
  revalidatePath("/", "layout");
  if (!columnGate(draft.columns, draft.preset || "").ok) {
    await rememberImportStep(viewer.stage, viewer, id, "columns");
    redirect(`/projects/${id}/sources/import/columns`);
  }
  if (needsConfirmPlaces(project)) {
    await rememberImportStep(viewer.stage, viewer, id, "places");
    redirect(`/projects/${id}/sources/import/places`);
  }
  if (unresolvedValues(draft, project, saved) > 0) {
    await rememberImportStep(viewer.stage, viewer, id, "values");
    redirect(`/projects/${id}/sources/import/values`);
  }
  await rememberImportStep(viewer.stage, viewer, id, "review");
  redirect(`/projects/${id}/sources/import/review`);
}

export async function rememberStep(projectId: string, step: "upload" | "columns" | "places" | "values" | "review") {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false as const, code: "sign-in" as const };
  return rememberImportStep(viewer.stage, viewer, projectId, step);
}

export async function saveColumnMap(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/sources/import/columns`;
  const viewer = await requireViewer(back);
  const project = (await projectShell(viewer.stage, id, viewer));
  const headers = project?.draft?.headers ?? [];
  const columns: ColumnChoice[] = headers.map((header, index) => {
    const posted = formData.get(`use-${index}`);
    const kept = project?.draft?.columns[index]?.use ?? "";
    return {
      header,
      use: (posted == null ? kept : String(posted)) as ColumnChoice["use"],
    };
  });
  const result = (await saveColumns(viewer.stage, viewer, id, columns));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  const next = (await projectShell(viewer.stage, id, viewer));
  if (next && needsConfirmPlaces(next)) {
    await rememberImportStep(viewer.stage, viewer, id, "places");
    redirect(`/projects/${id}/sources/import/places`);
  }
  await rememberImportStep(viewer.stage, viewer, id, "values");
  redirect(`/projects/${id}/sources/import/values`);
}

export async function addMissingValues(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/sources/import/values`;
  const viewer = await requireViewer(back);
  const confirmed: ConfirmedValue[] = [
    ...formData.getAll("tradeAdd").map((name) => ({ kind: "trade" as const, name: String(name) })),
    ...formData.getAll("companyAdd").map((name) => ({ kind: "company" as const, name: String(name) })),
    ...formData.getAll("placeName").map((name, index) => ({
      kind: "place" as const,
      name: String(name),
      rank: String(formData.getAll("placeRank")[index] ?? ""),
      parentId: String(formData.getAll("placeParentId")[index] ?? ""),
      parentName: String(formData.getAll("placeParentName")[index] ?? ""),
      parentRank: String(formData.getAll("placeParentRank")[index] ?? ""),
      underName: String(formData.getAll("placeUnder")[index] ?? ""),
    })),
  ];
  const datasetId = String(formData.get("datasetId") ?? "");
  const quality = datasetId ? `/projects/${id}/sources/${datasetId}/quality` : back;
  const result = datasetId
    ? await addMissingQualityPlaces(viewer.stage, viewer, id, datasetId, confirmed)
    : await addMissingValueRecords(viewer.stage, viewer, id, confirmed);
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${quality}?${failQuery(result)}`);
  redirect(`${quality}?n=added&added=${result.added}&skipped=${result.skipped}&what=value`);
}

export async function confirmPlaces(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/sources/import/places`;
  const viewer = await requireViewer(back);
  const places = readPlaces(String(formData.get("places") ?? ""));
  const removeIds = formData.getAll("removeId").map((item) => String(item));
  const result = await confirmPlaceTree(viewer.stage, viewer, id, {
    places,
    removeIds,
    confirmUsed: formData.get("confirmUsed") === "yes",
  });
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  const project = await projectShell(viewer.stage, id, viewer);
  const draft = project?.draft;
  if (!project || !draft) redirect(`/projects/${id}/sources`);
  const saved = project.datasets.find((item) => item.name.toLowerCase() === draft.datasetName.toLowerCase()) ?? null;
  if (unresolvedValues(draft, project, saved) > 0) {
    await rememberImportStep(viewer.stage, viewer, id, "values");
    redirect(`/projects/${id}/sources/import/values`);
  }
  await rememberImportStep(viewer.stage, viewer, id, "review");
  redirect(`/projects/${id}/sources/import/review`);
}

export async function chooseFloorHall(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/sources/import/values`;
  const viewer = await requireViewer(back);
  const result = await saveFloorHall(viewer.stage, viewer, id, String(formData.get("floor") ?? ""), String(formData.get("hallId") ?? ""));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}

function readPlaces(raw: string): RecommendedPlace[] {
  try {
    const parsed = JSON.parse(raw) as RecommendedPlace[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveMatch(projectId: string, kind: "places" | "statuses" | "trades" | "companies", raw: string, to: string) {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false as const, code: "sign-in" as const };
  const result = await saveMatchRecord(viewer.stage, viewer, projectId, kind, raw, to);
  revalidatePath("/", "layout");
  return result;
}

export async function saveValueMap(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/sources/import/values`;
  const viewer = await requireViewer(back);
  const result = (await saveValues(viewer.stage, viewer, id, {
    places: pairs(formData, "place"),
    statuses: pairs(formData, "status"),
    trades: pairs(formData, "trade"),
    companies: pairs(formData, "company"),
  }));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  await rememberImportStep(viewer.stage, viewer, id, "review");
  redirect(`/projects/${id}/sources/import/review`);
}

export async function acceptFile(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/sources/import/review`;
  const viewer = await requireViewer(back);
  const result = (await acceptImport(viewer.stage, viewer, id, {
    scope: String(formData.get("scope") ?? ""),
    oneTrade: formData.get("oneTrade") === "yes",
  }));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(`/projects/${id}/sources`);
}

export async function savePlaceMatches(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const datasetId = String(formData.get("datasetId") ?? "");
  const back = `/projects/${id}/sources/${datasetId}/quality`;
  const viewer = await requireViewer(back);
  const raws = formData.getAll("placeRaw").map((item) => String(item));
  const tos = formData.getAll("placeTo").map((item) => String(item));
  const result = (await matchCurrentPlaces(
    viewer.stage,
    viewer,
    id,
    datasetId,
    raws.map((raw, index) => ({ raw, to: tos[index] ?? "" })),
  ));
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(`${back}?placed=1`);
}

export async function deleteSource(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const datasetId = String(formData.get("datasetId") ?? "");
  const back = `/projects/${id}/sources`;
  const viewer = await requireViewer(back);
  await removeDataset(viewer.stage, viewer, id, datasetId);
  revalidatePath("/", "layout");
  redirect(back);
}

export async function cancelFile(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = `/projects/${id}/sources`;
  const viewer = await requireViewer(back);
  (await cancelImport(viewer.stage, viewer, id));
  revalidatePath("/", "layout");
  redirect(back);
}

function pairs(formData: FormData, prefix: string) {
  const raws = formData.getAll(`${prefix}Raw`).map((item) => String(item));
  const tos = formData.getAll(`${prefix}To`).map((item) => String(item));
  return raws.map((raw, index) => ({ raw, to: tos[index] ?? "" }));
}

async function requireViewer(back: string) {
  const viewer = await currentViewer();
  if (!viewer) redirect(`${back}?${failQuery({ ok: false, code: "sign-in" } satisfies Fail)}`);
  return viewer;
}

export async function decideName(formData: FormData) {
  const id = String(formData.get("projectId") ?? "");
  const back = String(formData.get("back") ?? "") || `/projects/${id}/sources/import/values`;
  const viewer = await requireViewer(back);
  const kind = formData.get("kind") === "trade" ? "trade" : "company";
  const result = await decideNameMatch(viewer.stage, viewer, id, {
    kind,
    raw: String(formData.get("raw") ?? ""),
    to: String(formData.get("to") ?? ""),
    keep: formData.get("keep") === "yes",
  });
  revalidatePath("/", "layout");
  if (!result.ok) redirect(`${back}?${failQuery(result)}`);
  redirect(back);
}
