import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { addPlace, cleanName, cleanProjectName, removePlace, renamePlace } from "./locations";
import { DEFAULT_TIME_ZONE, isTimeZone, structureById } from "./setup";
import type { Created, DataStage, Fail, Ok, Project, Rank } from "./types";

type StoreFile = { projects: Project[] };

export function listProjects(stage: DataStage) {
  return read(stage)
    .projects.map((project) => structuredClone(project))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export function getProject(stage: DataStage, id: string) {
  const project = read(stage).projects.find((item) => item.id === id);
  return project ? structuredClone(project) : null;
}

export function createProjectRecord(
  stage: DataStage,
  input: { name: string; structureId: string; copyFromId: string; owner: string },
): Created | Fail {
  const named = cleanProjectName(input.name);
  if (!named.ok) return named;
  const structure = structureById(input.structureId);
  if (!structure) return { ok: false, code: "need-structure" };

  return update(stage, (store) => {
    let trades: string[] = [];
    let companies: string[] = [];
    if (input.copyFromId) {
      const source = store.projects.find((project) => project.id === input.copyFromId);
      if (!source) return { ok: false, code: "missing-project" };
      trades = stringList(source.trades);
      companies = stringList(source.companies);
    }
    const id = crypto.randomUUID();
    store.projects.push({
      id,
      name: cleanName(input.name),
      owner: cleanName(input.owner).slice(0, 80),
      timeZone: DEFAULT_TIME_ZONE,
      structureId: structure.id,
      ranks: [...structure.ranks],
      locations: [],
      trades,
      companies,
      questions: [],
    });
    return { ok: true, id };
  });
}

export function updateProjectRecord(
  stage: DataStage,
  id: string,
  input: { name: string; owner: string; timeZone: string },
): Ok | Fail {
  const named = cleanProjectName(input.name);
  if (!named.ok) return named;
  if (!isTimeZone(input.timeZone)) return { ok: false, code: "bad-zone" };
  return update(stage, (store) => {
    const project = store.projects.find((item) => item.id === id);
    if (!project) return { ok: false, code: "missing-project" };
    project.name = cleanName(input.name);
    project.owner = cleanName(input.owner).slice(0, 80);
    project.timeZone = input.timeZone;
    return { ok: true };
  });
}

export function deleteProjectRecord(stage: DataStage, id: string, confirm: string): Ok | Fail {
  if (confirm !== "yes") return { ok: false, code: "confirm" };
  return update(stage, (store) => {
    const before = store.projects.length;
    store.projects = store.projects.filter((project) => project.id !== id);
    if (store.projects.length === before) return { ok: false, code: "missing-project" };
    return { ok: true };
  });
}

export function addPlaceRecord(
  stage: DataStage,
  projectId: string,
  input: { name: string; rank: string; parentId: string },
): Ok | Fail {
  return update(stage, (store) => {
    const project = store.projects.find((item) => item.id === projectId);
    if (!project) return { ok: false, code: "missing-project" };
    return addPlace(project, {
      id: crypto.randomUUID(),
      name: input.name,
      rank: input.rank as Rank,
      parentId: input.parentId || null,
    });
  });
}

export function renamePlaceRecord(
  stage: DataStage,
  projectId: string,
  placeId: string,
  name: string,
): Ok | Fail {
  return update(stage, (store) => {
    const project = store.projects.find((item) => item.id === projectId);
    if (!project) return { ok: false, code: "missing-project" };
    return renamePlace(project, placeId, name);
  });
}

export function removePlaceRecord(stage: DataStage, projectId: string, placeId: string): Ok | Fail {
  return update(stage, (store) => {
    const project = store.projects.find((item) => item.id === projectId);
    if (!project) return { ok: false, code: "missing-project" };
    return removePlace(project, placeId);
  });
}

function update<T extends { ok: boolean }>(stage: DataStage, fn: (store: StoreFile) => T): T {
  const draft = structuredClone(read(stage));
  const result = fn(draft);
  if (result.ok) write(stage, draft);
  return result;
}

function read(stage: DataStage): StoreFile {
  const file = fileFor(stage);
  if (!existsSync(file)) return { projects: [] };
  const parsed = JSON.parse(readFileSync(file, "utf8")) as StoreFile;
  if (!parsed || !Array.isArray(parsed.projects)) return { projects: [] };
  return parsed;
}

function write(stage: DataStage, store: StoreFile) {
  const file = fileFor(stage);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(store, null, 2));
}

function fileFor(stage: DataStage) {
  if (process.env.COOPAI_STORE) return process.env.COOPAI_STORE;
  return path.join(process.cwd(), "data", `store-${stage}.json`);
}

function stringList(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => cleanName(item))
    .filter(Boolean)
    .slice(0, 200);
}
