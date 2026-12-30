import { Conversation } from "@/components/Conversation";
import { first } from "@/components/Notice";
import { answerFor } from "@/lib/answer-model";
import { openingGreeting } from "@/lib/greeting";
import { allowModelCall } from "@/lib/model-limit";
import { openProject, openProjectRows } from "@/lib/project-page";
import { projectDashboards, readChat } from "@/lib/store";

export default async function AssistantPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const question = first(query.q) ?? "";
  const opened = question ? await openProjectRows(id) : await openProject(id);
  if (!opened) return null;
  const { project, role, viewer } = opened;
  const chatId = first(query.chat) ?? "";
  const savedChat = await readChat(opened.viewer.stage, opened.viewer, chatId);
  const saved = savedChat && savedChat.projectId === project.id ? savedChat.turns : [];
  const turns =
    saved.length > 0
      ? saved
      : question && (await allowModelCall(viewer.sub))
        ? [{ question, answer: await answerFor([project], question) }]
        : [];
  const canSave = role === "admin" || role === "member" || role === "standard";
  const boards = await projectDashboards(viewer.stage, viewer, project.id);

  return (
    <Conversation
      key={saved.length > 0 ? chatId : question || "new"}
      projectId={project.id}
      placeholder="Ask anything..."
      canSave={canSave}
      canAttach={canSave}
      dashboards={boards}
      turns={turns}
      chatId={saved.length > 0 ? chatId : ""}
      base={`/projects/${project.id}/assistant`}
      greeting={openingGreeting()}
    />
  );
}
