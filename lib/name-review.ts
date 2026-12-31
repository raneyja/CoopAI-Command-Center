import { askModelNames, importSuggestions } from "./name-suggest";
import { projectShell, saveModelNames } from "./store";
import type { Person, Project } from "./types";
import type { DataStage } from "./types";

/** Suggestions for the open import. The model is asked the first time this import reaches the review. */
export async function reviewSuggestions(stage: DataStage, person: Person, project: Project) {
  if (!project.draft) return [];
  if (!project.draft.modelNames) {
    await saveModelNames(stage, person, project.id, await askModelNames(project));
    const fresh = await projectShell(stage, project.id, person);
    if (fresh) project = fresh;
  }
  return importSuggestions(project);
}
