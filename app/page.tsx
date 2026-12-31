import Link from "next/link";
import { LockedWork } from "@/components/LockedWork";
import { NewProjectForm } from "@/components/NewProjectForm";
import { PortfolioStage } from "@/components/PortfolioStage";
import { first, Notice } from "@/components/Notice";
import { Shell } from "@/components/Shell";
import { openingGreeting } from "@/lib/greeting";
import { longDate } from "@/lib/import";
import { findMember } from "@/lib/members";
import { canCreateProject, customerSeat, ensureFounder, inviteOnly, listChats, pendingInvitePath, portfolioDashboards, readChat, subscriptionLock } from "@/lib/store";
import { visibleProjects } from "@/lib/project-page";
import { coopaiSignInOn } from "@/lib/signin-config";
import { redirect } from "next/navigation";
import { STRUCTURES } from "@/lib/setup";
import type { Project } from "@/lib/types";

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const question = first(query.q) ?? "";
  const chatId = first(query.chat) ?? "";
  const loaded = await visibleProjects();
  const { viewer, projects } = loaded;
  if (!viewer && coopaiSignInOn()) redirect("/sign-in");
  if (viewer) await ensureFounder(viewer.stage, viewer);
  const founderNote = viewer?.founderNote;
  if (viewer && (await inviteOnly(viewer.stage, viewer))) {
    const pending = await pendingInvitePath(viewer.stage, viewer.email);
    if (pending) redirect(pending);
    return (
      <Shell viewerName={viewer.name} projects={[]}>
        <h1>CoopAI is invite only.</h1>
      </Shell>
    );
  }
  const lock = viewer ? await subscriptionLock(viewer.stage, viewer) : null;
  if (viewer && lock) {
    return <LockedWork viewerName={viewer.name} sentence={lock.sentence} />;
  }
  const seat = viewer ? await customerSeat(viewer.stage, viewer) : null;
  if (viewer && seat?.role === "standard" && projects.length === 0) {
    return (
      <Shell viewerName={viewer.name} viewerRole="Standard user" projects={[]}>
        <h1>Ask your admin.</h1>
      </Shell>
    );
  }
  const [savedChat, chats, boards, canCreate] = viewer
    ? await Promise.all([
        chatId ? readChat(viewer.stage, viewer, chatId) : null,
        listChats(viewer.stage, viewer, ""),
        portfolioDashboards(viewer.stage, viewer),
        canCreateProject(viewer.stage, viewer),
      ])
    : [null, [], [], false];
  const turns = savedChat && savedChat.projectId === "" ? savedChat.turns : [];
  const opening = turns.length > 0 ? "" : question;
  const attachProjects = viewer
    ? projects.flatMap((project) => {
        const member = findMember(project.members, viewer);
        if (seat?.role === "standard" || seat?.role === "admin") return [{ id: project.id, name: project.name }];
        return member && member.role !== "viewer" ? [{ id: project.id, name: project.name }] : [];
      })
    : [];
  const canSave = attachProjects.length > 0;
  const donors = projects.filter((project) => project.trades.length > 0 || project.companies.length > 0);

  return (
    <Shell
      viewerName={viewer?.name ?? ""}
      viewerRole={seat?.role === "standard" ? "Standard user" : seat?.role === "admin" ? "Admin" : undefined}
      projects={projects.map((project) => ({ id: project.id, name: project.name }))}
      chats={chats}
      peopleHref={seat?.role === "admin" ? "/people" : undefined}
      logHref={seat?.role === "admin" ? "/log" : undefined}
    >
      {founderNote ? <p className="hint">{founderNote}</p> : null}
      {viewer ? (
        <PortfolioStage
          key={turns.length > 0 ? chatId : question || "new"}
          started={turns.length > 0 || Boolean(opening)}
          opening={opening}
          projectId=""
          placeholder="Ask anything..."
          canSave={canSave}
          canAttach={canSave}
          attachProjects={attachProjects}
          dashboards={boards}
          turns={turns}
          chatId={turns.length > 0 ? chatId : ""}
          base="/"
          greeting={openingGreeting()}
          before={
            <Notice
              n={first(query.n)}
              name={first(query.name)}
              child={first(query.child)}
              parent={first(query.parent)}
              structure={first(query.structure)}
            />
          }
          after={
            <section className="project-home">
              <div className="projects-head">
                <h2>Your projects</h2>
                {canCreate ? (
                  <NewProjectForm
                    structures={STRUCTURES.map((structure) => ({ id: structure.id, label: structure.label }))}
                    donors={donors.map((project) => ({ id: project.id, name: project.name }))}
                  />
                ) : null}
              </div>
              {projects.length === 0 ? (
                <p className="hint">No projects yet.</p>
              ) : (
                <ul className="project-list">
                  {projects.map((project) => (
                    <li key={project.id}>
                      <Link className="project-row" href={`/projects/${project.id}/assistant`}>
                        <strong>{project.name}</strong>
                        <span>{projectLine(project)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          }
        />
      ) : (
        <>
          <h1>Projects</h1>
          <p className="sub">Sign in to see projects.</p>
          <section className="project-home">
            <div className="projects-head">
              <h2>Your projects</h2>
            </div>
            {projects.length === 0 ? (
              <p className="hint">No projects yet.</p>
            ) : (
              <ul className="project-list">
                {projects.map((project) => (
                  <li key={project.id}>
                    <Link className="project-row" href={`/projects/${project.id}/assistant`}>
                      <strong>{project.name}</strong>
                      <span>{projectLine(project)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </Shell>
  );
}

function projectLine(project: Project) {
  const sources = project.datasets.length;
  const sourceText = sources === 1 ? "1 source" : `${sources} sources`;
  const dates = project.datasets
    .map((dataset) => dataset.versions.find((version) => version.current)?.exportDate ?? "")
    .filter(Boolean)
    .sort();
  const latest = dates.at(-1);
  return latest ? `${sourceText} · ${longDate(latest)}` : `${sourceText} · No files yet`;
}
