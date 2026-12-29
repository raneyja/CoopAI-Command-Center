import { notFound } from "next/navigation";
import { Shell } from "@/components/Shell";
import { operatorRailHref } from "@/lib/operator-page";
import { roleLabelFor } from "@/lib/roles";
import { openProject, visibleProjects } from "@/lib/project-page";
import { customerSeat, listChats } from "@/lib/store";

export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const opened = await openProject(id);
  if (!opened) {
    const { viewer, projects } = await visibleProjects();
    if (!viewer) {
      return (
        <Shell viewerName="" projects={[]}>
          <h1>Sign in to open a project.</h1>
        </Shell>
      );
    }
    notFound();
  }
  const { projects } = await visibleProjects();
  const chats = await listChats(opened.viewer.stage, opened.viewer, opened.project.id);
  const seat = await customerSeat(opened.viewer.stage, opened.viewer);
  const operatorHref = await operatorRailHref();
  return (
    <Shell
      viewerName={opened.viewer.name}
      viewerRole={roleLabelFor(opened.role)}
      projects={projects.map((item) => ({ id: item.id, name: item.name }))}
      project={{ id: opened.project.id, name: opened.project.name }}
      chats={chats}
      hideSources={opened.role === "standard"}
      peopleHref={seat?.role === "admin" ? "/people" : undefined}
      operatorHref={operatorHref}
    >
      {children}
    </Shell>
  );
}
