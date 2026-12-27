import { notFound } from "next/navigation";
import { Shell } from "@/components/Shell";
import { roleLabel } from "@/lib/members";
import { openProject, visibleProjects } from "@/lib/project-page";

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
  return (
    <Shell
      viewerName={opened.viewer.name}
      viewerRole={roleLabel(opened.role)}
      projects={projects.map((item) => ({ id: item.id, name: item.name }))}
      project={{ id: opened.project.id, name: opened.project.name, questions: opened.project.questions }}
    >
      {children}
    </Shell>
  );
}
