import { OperatorShell } from "@/components/OperatorShell";
import { Shell } from "@/components/Shell";
import { openOperator } from "@/lib/operator-page";
import { operatorRailHref } from "@/lib/operator-page";
import { visibleProjects } from "@/lib/project-page";
import { noteAccessDenied } from "@/lib/store";

export default async function OperatorLayout({ children }: { children: React.ReactNode }) {
  const opened = await openOperator();
  if (opened) {
    return <OperatorShell viewerName={opened.viewer.name}>{children}</OperatorShell>;
  }
  const { viewer, projects } = await visibleProjects();
  if (!viewer) {
    return (
      <Shell viewerName="" projects={[]}>
        <h1>Sign in to open this page.</h1>
      </Shell>
    );
  }
  await noteAccessDenied(viewer.stage, viewer);
  return (
    <Shell
      viewerName={viewer.name}
      projects={projects.map((project) => ({ id: project.id, name: project.name }))}
      operatorHref={await operatorRailHref()}
    >
      <h1>This page is not here.</h1>
    </Shell>
  );
}
