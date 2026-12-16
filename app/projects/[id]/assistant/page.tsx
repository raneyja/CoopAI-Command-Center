import { Conversation } from "@/components/Conversation";
import { first } from "@/components/Notice";
import { answerFor } from "@/lib/answer-model";
import { longDate } from "@/lib/import";
import { openProject } from "@/lib/project-page";
import { readChat } from "@/lib/store";

export default async function AssistantPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const opened = await openProject(id);
  if (!opened) return null;
  const { project, role } = opened;
  const question = first(query.q) ?? "";
  const chatId = first(query.chat) ?? "";
  const savedChat = await readChat(opened.viewer.stage, opened.viewer, chatId);
  const saved = savedChat && savedChat.projectId === project.id ? savedChat.turns : [];
  const turns = saved.length > 0 ? saved : question ? [{ question, answer: await answerFor([project], question) }] : [];
  const sources = project.datasets.flatMap((dataset) => {
    const current = dataset.versions.find((version) => version.current);
    return current ? [`${dataset.name} · ${longDate(current.exportDate)}`] : [];
  });
  const canSave = role === "admin" || role === "member";

  return (
    <Conversation
      projectId={project.id}
      placeholder="Ask about this project"
      clearHref={`/projects/${project.id}/assistant`}
      canSave={canSave}
      dashboards={project.dashboards}
      turns={turns}
      chatId={saved.length > 0 ? chatId : ""}
      base={`/projects/${project.id}/assistant`}
      sourcesLine={sources.length > 0 ? sources.join(" · ") : "Import a file to ask about it."}
    />
  );
}
