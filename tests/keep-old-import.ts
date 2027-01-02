import type { Person } from "../lib/types";

/** A project that already has places keeps today’s import. */
export async function keepOldImport(person: Person, projectId: string) {
  const store = await import("../lib/store");
  const project = await store.projectFor("production", projectId, person);
  if (!project || project.locations.length > 0 || project.treeFromSchedule) return;
  const rank = project.ranks[0];
  if (!rank) return;
  await store.addPlaceRecord("production", person, projectId, { name: "Site", rank, parentId: "" });
}
