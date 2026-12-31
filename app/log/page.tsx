import { LockedWork } from "@/components/LockedWork";
import { LogTable } from "@/components/CustomerLogCard";
import { Shell } from "@/components/Shell";
import { seatWord, shellPerson } from "@/lib/shell-person";
import { customerLog, customerSeat, listProjectShells, subscriptionLock } from "@/lib/store";
import { redirect } from "next/navigation";
import { coopaiSignInOn } from "@/lib/signin-config";
import { currentViewer } from "@/lib/viewer";

export default async function CustomerLogPage() {
  const viewer = await currentViewer();
  if (!viewer) {
    if (coopaiSignInOn()) redirect("/sign-in");
    return (
      <Shell viewerName="" projects={[]}>
        <h1>Sign in to open this page.</h1>
      </Shell>
    );
  }
  const lock = await subscriptionLock(viewer.stage, viewer);
  if (lock) return <LockedWork {...shellPerson(viewer)} sentence={lock.sentence} />;
  const seat = await customerSeat(viewer.stage, viewer);
  const listed = await customerLog(viewer.stage, viewer);
  const projects = await listProjectShells(viewer.stage, viewer);
  if (!seat || seat.role !== "admin" || !listed) {
    return (
      <Shell {...shellPerson(viewer, seatWord(seat?.role))} projects={projects.map((project) => ({ id: project.id, name: project.name }))}>
        <h1>This page is not here.</h1>
      </Shell>
    );
  }

  return (
    <Shell
      {...shellPerson(viewer, "Admin")}
      projects={projects.map((project) => ({ id: project.id, name: project.name }))}
      peopleHref="/people"
      logHref="/log"
    >
      <h1>Log</h1>
      <p className="sub">{listed.name}</p>
      <section className="card">
        <LogTable lines={listed.lines} />
      </section>
    </Shell>
  );
}
