import { NewProjectForm } from "@/components/NewProjectForm";
import { PortfolioStage } from "@/components/PortfolioStage";
import { answerFor } from "@/lib/answer-model";
import { first, Notice } from "@/components/Notice";
import { Shell } from "@/components/Shell";
import { openingGreeting } from "@/lib/greeting";
import { longDate } from "@/lib/import";
import { findMember } from "@/lib/members";
import { portfolioDashboards, portfolioQuestions, readChat } from "@/lib/store";
import { visibleProjects } from "@/lib/project-page";
import { STRUCTURES } from "@/lib/setup";
import type { Project } from "@/lib/types";

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const { viewer, projects } = await visibleProjects();
  const question = first(query.q) ?? "";
  const chatId = first(query.chat) ?? "";
  const savedChat = viewer && chatId ? await readChat(viewer.stage, viewer, chatId) : null;
  const saved = savedChat && savedChat.projectId === "" ? savedChat.turns : [];
  const turns = saved.length > 0 ? saved : viewer && question ? [{ question, answer: await answerFor(projects, question) }] : [];
  const recent = viewer ? (await portfolioQuestions(viewer.stage)).slice(0, 6) : [];
  const boards = viewer ? (await portfolioDashboards(viewer.stage)) : [];
  const attachProjects = viewer
    ? projects.flatMap((project) => {
        const member = findMember(project.members, viewer);
        return member && member.role !== "viewer" ? [{ id: project.id, name: project.name }] : [];
      })
    : [];
  const canSave = attachProjects.length > 0;
  const donors = projects.filter((project) => project.trades.length > 0 || project.companies.length > 0);
  const count =
    projects.length === 0 ? "No projects yet" : projects.length === 1 ? "1 project" : `${projects.length} projects`;

  return (
    <Shell
      viewerName={viewer?.name ?? ""}
      projects={projects.map((project) => ({ id: project.id, name: project.name }))}
    >
      <div className="page-column">
        {viewer ? (
          <PortfolioStage
            key={saved.length > 0 ? chatId : question || "new"}
            started={turns.length > 0}
            projectId=""
            placeholder="Ask anything..."
            canSave={canSave}
            canAttach={canSave}
            attachProjects={attachProjects}
            dashboards={boards}
            turns={turns}
            chatId={saved.length > 0 ? chatId : ""}
            base="/"
            greeting={openingGreeting()}
            before={
              <>
                <Notice
                  n={first(query.n)}
                  name={first(query.name)}
                  child={first(query.child)}
                  parent={first(query.parent)}
                  structure={first(query.structure)}
                />
                <h1>Projects</h1>
                <p className="sub">{count}</p>
              </>
            }
            recent={
              recent.length > 0 ? (
                <p className="hint">
                  {recent.map((line) => (
                    <a key={line} href={`/?q=${encodeURIComponent(line)}`}>
                      {line}
                    </a>
                  ))}
                </p>
              ) : null
            }
            after={
              <section className="project-home">
                <div className="projects-head">
                  <h2>Your projects</h2>
                  <NewProjectForm
                    structures={STRUCTURES.map((structure) => ({ id: structure.id, label: structure.label }))}
                    donors={donors.map((project) => ({ id: project.id, name: project.name }))}
                  />
                </div>
                {projects.length === 0 ? (
                  <p className="hint">No projects yet.</p>
                ) : (
                  <ul className="project-list">
                    {projects.map((project) => (
                      <li key={project.id}>
                        <a className="project-row" href={`/projects/${project.id}/assistant`}>
                          <strong>{project.name}</strong>
                          <span>{projectLine(project)}</span>
                        </a>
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
                      <a className="project-row" href={`/projects/${project.id}/assistant`}>
                        <strong>{project.name}</strong>
                        <span>{projectLine(project)}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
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
