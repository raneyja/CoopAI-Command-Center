import { Conversation } from "@/components/Conversation";
import { first } from "@/components/Notice";
import { openingGreeting } from "@/lib/greeting";
import { openProject } from "@/lib/project-page";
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
  const opened = await openProject(id);
  if (!opened) return null;
  const { project, role, viewer } = opened;
  const chatId = first(query.chat) ?? "";
  const [savedChat, boards] = await Promise.all([
    chatId ? readChat(viewer.stage, viewer, chatId) : null,
    projectDashboards(viewer.stage, viewer, project.id),
  ]);
  const saved = savedChat && savedChat.projectId === project.id ? savedChat.turns : [];
  const canSave = role === "admin" || role === "member" || role === "standard";

  return (
    <Conversation
      key={saved.length > 0 ? chatId : question || "new"}
      projectId={project.id}
      placeholder="Ask anything..."
      canSave={canSave}
      canAttach={canSave}
      dashboards={boards}
      turns={saved}
      opening={saved.length > 0 ? "" : question}
      chatId={saved.length > 0 ? chatId : ""}
      base={`/projects/${project.id}/assistant`}
      greeting={openingGreeting()}
    />
  );
}
