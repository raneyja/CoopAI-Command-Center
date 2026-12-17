import { notFound } from "next/navigation";
import { Shell } from "@/components/Shell";
import { findMember, roleLabel } from "@/lib/members";
import { listProjects, projectFor } from "@/lib/store";
import { currentViewer } from "@/lib/viewer";

export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const viewer = await currentViewer();
  if (!viewer) {
    return (
      <Shell viewerName="" projects={[]}>
        <h1>Sign in to open a project.</h1>
      </Shell>
    );
  }
  const project = (await projectFor(viewer.stage, id, viewer));
  if (!project) notFound();
  const projects = (await listProjects(viewer.stage, viewer));
  const role = findMember(project.members, viewer)?.role;
  return (
    <Shell
      viewerName={viewer.name}
      viewerRole={role ? roleLabel(role) : ""}
      projects={projects.map((item) => ({ id: item.id, name: item.name }))}
      project={{ id: project.id, name: project.name, questions: project.questions }}
    >
      {children}
    </Shell>
  );
}
