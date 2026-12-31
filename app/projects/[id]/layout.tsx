import { notFound } from "next/navigation";
import { LockedWork } from "@/components/LockedWork";
import { Shell } from "@/components/Shell";
import { roleLabelFor } from "@/lib/roles";
import { seatWord, shellPerson } from "@/lib/shell-person";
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
  const lock = viewer ? await subscriptionLock(viewer.stage, viewer) : null;
  if (viewer && lock) return <LockedWork {...shellPerson(viewer)} sentence={lock.sentence} />;
  const rail = viewer ? listChats(viewer.stage, viewer, id) : Promise.resolve([]);
  rail.catch(() => undefined);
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
  const [{ projects }, chats, seat] = await Promise.all([visibleProjects(), rail, customerSeat(opened.viewer.stage, opened.viewer)]);
  return (
    <Shell
      {...shellPerson(opened.viewer, seatWord(seat?.role) ?? roleLabelFor(opened.role))}
      projects={projects.map((item) => ({ id: item.id, name: item.name }))}
      project={{ id: opened.project.id, name: opened.project.name }}
      chats={chats}
      hideSources={opened.role === "standard"}
      peopleHref={seat?.role === "admin" ? "/people" : undefined}
      logHref={seat?.role === "admin" ? "/log" : undefined}
    >
      {children}
    </Shell>
  );
}
