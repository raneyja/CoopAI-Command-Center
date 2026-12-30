import { notFound } from "next/navigation";
import { LockedWork } from "@/components/LockedWork";
import { Shell } from "@/components/Shell";
import { operatorRailHref } from "@/lib/operator-page";
import { roleLabelFor } from "@/lib/roles";
import { openProject, visibleProjects } from "@/lib/project-page";
import { customerSeat, listChats, subscriptionLock } from "@/lib/store";
import { redirect } from "next/navigation";
import { coopaiSignInOn } from "@/lib/signin-config";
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
  const operatorHref = viewer ? await operatorRailHref() : undefined;
  const lock = viewer ? await subscriptionLock(viewer.stage, viewer) : null;
  if (viewer && lock) return <LockedWork viewerName={viewer.name} sentence={lock.sentence} operatorHref={operatorHref} />;
  const opened = await openProject(id);
  if (!opened) {
    const visible = await visibleProjects();
    if (!visible.viewer) {
      if (coopaiSignInOn()) redirect("/sign-in");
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
  return (
    <Shell
      viewerName={opened.viewer.name}
      viewerRole={roleLabelFor(opened.role)}
      projects={projects.map((item) => ({ id: item.id, name: item.name }))}
      project={{ id: opened.project.id, name: opened.project.name }}
      chats={chats}
      hideSources={opened.role === "standard"}
      peopleHref={seat?.role === "admin" ? "/people" : undefined}
      logHref={seat?.role === "admin" ? "/log" : undefined}
      operatorHref={operatorHref}
    >
      {children}
    </Shell>
  );
}
