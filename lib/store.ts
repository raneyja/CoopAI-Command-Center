import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { addPlace, cleanName, cleanProjectName, removePlace, renamePlace } from "./locations";
import { displayName, findMember, inviteMember, removeMember, requireAdmin, setMemberRole } from "./members";
import { DEFAULT_TIME_ZONE, isTimeZone, structureById } from "./setup";
import type { Created, DataStage, Fail, Ok, Person, Project, Rank } from "./types";

type StoreFile = { projects: Project[] };

export function listProjects(stage: DataStage, person: Person) {
  return read(stage)
    .projects.filter((project) => findMember(project.members, person))
    .map((project) => structuredClone(project))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export function projectFor(stage: DataStage, id: string, person: Person) {
  const project = read(stage).projects.find((item) => item.id === id);
  if (!project || !findMember(project.members, person)) return null;
  const member = findMember(project.members, person);
  if (member && !member.sub && person.sub) {
    update(stage, (store) => {
      const row = store.projects.find((item) => item.id === id);
      const match = row && findMember(row.members, person);
      if (match && !match.sub) match.sub = person.sub;
      return { ok: true as const };
    });
  }
  const fresh = read(stage).projects.find((item) => item.id === id);
  return fresh ? structuredClone(fresh) : null;
}

export function createProjectRecord(
  stage: DataStage,
  input: { name: string; structureId: string; copyFromId: string; person: Person },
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
      if (!source || !findMember(source.members, input.person)) return { ok: false, code: "missing-project" };
      trades = stringList(source.trades);
      companies = stringList(source.companies);
    }
    const id = crypto.randomUUID();
    const name = displayName(input.person);
    store.projects.push({
      id,
      name: cleanName(input.name),
      owner: name.slice(0, 80),
      timeZone: DEFAULT_TIME_ZONE,
      structureId: structure.id,
      ranks: [...structure.ranks],
      locations: [],
      members: [
        {
          id: crypto.randomUUID(),
          sub: input.person.sub,
          email: input.person.email,
          name,
          role: "admin",
        },
      ],
      trades,
      companies,
      questions: [],
    });
    return { ok: true, id };
  });
}

export function updateProjectRecord(
  stage: DataStage,
  person: Person,
  id: string,
  input: { name: string; owner: string; timeZone: string },
): Ok | Fail {
  const named = cleanProjectName(input.name);
  if (!named.ok) return named;
  if (!isTimeZone(input.timeZone)) return { ok: false, code: "bad-zone" };
  return update(stage, (store) => {
    const project = store.projects.find((item) => item.id === id);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = requireAdmin(project, person);
    if (!gate.ok) return gate;
    project.name = cleanName(input.name);
    project.owner = cleanName(input.owner).slice(0, 80);
    project.timeZone = input.timeZone;
    return { ok: true };
  });
}

export function deleteProjectRecord(stage: DataStage, person: Person, id: string, confirm: string): Ok | Fail {
  if (confirm !== "yes") return { ok: false, code: "confirm" };
  return update(stage, (store) => {
    const project = store.projects.find((item) => item.id === id);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = requireAdmin(project, person);
    if (!gate.ok) return gate;
    const before = store.projects.length;
    store.projects = store.projects.filter((item) => item.id !== id);
    if (store.projects.length === before) return { ok: false, code: "missing-project" };
    return { ok: true };
  });
}

export function addPlaceRecord(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { name: string; rank: string; parentId: string },
): Ok | Fail {
  return update(stage, (store) => {
    const project = store.projects.find((item) => item.id === projectId);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = requireAdmin(project, person);
    if (!gate.ok) return gate;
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
  person: Person,
  projectId: string,
  placeId: string,
  name: string,
): Ok | Fail {
  return update(stage, (store) => {
    const project = store.projects.find((item) => item.id === projectId);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = requireAdmin(project, person);
    if (!gate.ok) return gate;
    return renamePlace(project, placeId, name);
  });
}

export function removePlaceRecord(stage: DataStage, person: Person, projectId: string, placeId: string): Ok | Fail {
  return update(stage, (store) => {
    const project = store.projects.find((item) => item.id === projectId);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = requireAdmin(project, person);
    if (!gate.ok) return gate;
    return removePlace(project, placeId);
  });
}

function update<T extends { ok: boolean }>(stage: DataStage, fn: (store: StoreFile) => T): T {
  const draft = structuredClone(read(stage));
  const result = fn(draft);
  if (result.ok) write(stage, draft);
  return result;
}

export function inviteMemberRecord(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { name: string; email: string; role: string },
): Ok | Fail {
  return update(stage, (store) => {
    const project = store.projects.find((item) => item.id === projectId);
    if (!project) return { ok: false, code: "missing-project" };
    return inviteMember(project, { ...input, id: crypto.randomUUID(), actor: person });
  });
}

export function setMemberRoleRecord(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { memberId: string; role: string },
): Ok | Fail {
  return update(stage, (store) => {
    const project = store.projects.find((item) => item.id === projectId);
    if (!project) return { ok: false, code: "missing-project" };
    return setMemberRole(project, { ...input, actor: person });
  });
}

export function removeMemberRecord(stage: DataStage, person: Person, projectId: string, memberId: string): Ok | Fail {
  return update(stage, (store) => {
    const project = store.projects.find((item) => item.id === projectId);
    if (!project) return { ok: false, code: "missing-project" };
    return removeMember(project, { memberId, actor: person });
  });
}

function read(stage: DataStage): StoreFile {
  const file = fileFor(stage);
  if (!existsSync(file)) return { projects: [] };
  const parsed = JSON.parse(readFileSync(file, "utf8")) as StoreFile;
  if (!parsed || !Array.isArray(parsed.projects)) return { projects: [] };
  for (const project of parsed.projects) {
    if (!Array.isArray(project.members)) project.members = [];
  }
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
