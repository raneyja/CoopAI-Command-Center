import { createProject } from "@/app/actions";
import { askQuestion } from "@/app/ask-actions";
import { AnswerCard } from "@/components/AnswerCard";
import { SaveChart } from "@/components/SaveChart";
import { first, Notice } from "@/components/Notice";
import { Shell } from "@/components/Shell";
import { suggestions } from "@/lib/answer";
import { answerFor } from "@/lib/answer-model";
import { findMember } from "@/lib/members";
import { portfolioDashboards, portfolioQuestions } from "@/lib/store";
import { visibleProjects } from "@/lib/project-page";
import { STRUCTURES } from "@/lib/setup";

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const { viewer, projects } = await visibleProjects();
  const question = first(query.q);
  const answer = viewer && question ? await answerFor(projects, question) : null;
  const ideas = viewer ? suggestions(projects) : [];
  const recent = viewer ? portfolioQuestions(viewer.stage).slice(0, 6) : [];
  const boards = viewer ? portfolioDashboards(viewer.stage) : [];
  const canSave = viewer
    ? projects.some((project) => {
        const member = findMember(project.members, viewer);
        return member && member.role !== "viewer";
      })
    : false;
  const donors = projects.filter((project) => project.trades.length > 0 || project.companies.length > 0);
  const count =
    projects.length === 0 ? "No projects yet" : projects.length === 1 ? "1 project" : `${projects.length} projects`;

  return (
    <Shell
      viewerName={viewer?.name ?? ""}
      projects={projects.map((project) => ({ id: project.id, name: project.name }))}
    >
      <Notice
        n={first(query.n)}
        name={first(query.name)}
        child={first(query.child)}
        parent={first(query.parent)}
        structure={first(query.structure)}
      />
      <h1>Projects</h1>
      <p className="sub">{viewer ? count : "Sign in to see projects."}</p>
      {viewer ? (
        <section className="card ask-card">
          <h2>Ask across these projects</h2>
          <form action={askQuestion} className="ask">
            <input type="hidden" name="projectId" value="" />
            <input name="question" required maxLength={240} defaultValue={question} placeholder="Ask across your projects" aria-label="Question" />
            <button className="primary" type="submit">
              Ask
            </button>
          </form>
          {answer ? <AnswerCard answer={answer} base="/" /> : null}
          {answer && question && canSave ? <SaveChart projectId="" question={question} dashboards={boards} /> : null}
          {!answer && ideas.length > 0 ? (
            <div className="followups">
              {ideas.map((line) => (
                <a key={line} href={`/?q=${encodeURIComponent(line)}`}>
                  {line}
                </a>
              ))}
            </div>
          ) : null}
          {recent.length > 0 ? (
            <p className="hint">
              {recent.map((line) => (
                <a key={line} href={`/?q=${encodeURIComponent(line)}`}>
                  {line}
                </a>
              ))}
            </p>
          ) : null}
        </section>
      ) : null}
      <div className="home-grid">
        <section className="card">
          <h2>Your projects</h2>
          {projects.length === 0 ? (
            <p className="hint">No projects yet.</p>
          ) : (
            <table className="sheet">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Sources</th>
                  <th>Last refresh</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((project) => (
                  <tr key={project.id}>
                    <td data-label="Project">
                      <a href={`/projects/${project.id}/assistant`}>{project.name}</a>
                    </td>
                    <td data-label="Sources">0</td>
                    <td data-label="Last refresh">—</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        {viewer ? (
          <section className="card">
            <h2>New project</h2>
            <form action={createProject}>
              <label className="entry">
                <span>Project name</span>
                <input name="name" required maxLength={80} autoComplete="off" />
              </label>
              <label className="entry">
                <span>Location structure</span>
                <select name="structure" defaultValue={STRUCTURES[0].id}>
                  {STRUCTURES.map((structure) => (
                    <option key={structure.id} value={structure.id}>
                      {structure.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="entry">
                <span>Start from</span>
                <select name="copyFrom" defaultValue="">
                  <option value="">Blank</option>
                  {donors.map((project) => (
                    <option key={project.id} value={project.id}>
                      Copy trades and companies from {project.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="hint">Add places once the project is created.</p>
              <div className="form-actions">
                <button className="ghost" type="reset">
                  Cancel
                </button>
                <button className="primary">Create project</button>
              </div>
            </form>
          </section>
        ) : null}
      </div>
    </Shell>
  );
}
