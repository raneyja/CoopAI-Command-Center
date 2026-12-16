import Link from "next/link";
import { askQuestion } from "@/app/ask-actions";
import { AnswerCard } from "@/components/AnswerCard";
import { SaveChart } from "@/components/SaveChart";
import { first } from "@/components/Notice";
import { suggestions } from "@/lib/answer";
import { answerFor } from "@/lib/answer-model";
import { longDate } from "@/lib/import";
import { openProject } from "@/lib/project-page";

export default async function AssistantPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const opened = await openProject(id);
  if (!opened) return null;
  const { project, role } = opened;
  const question = first(query.q);
  const answer = question ? await answerFor([project], question) : null;
  const ideas = suggestions([project]);
  const sources = project.datasets.flatMap((dataset) => {
    const current = dataset.versions.find((version) => version.current);
    return current ? [`${dataset.name} · ${longDate(current.exportDate)}`] : [];
  });

  return (
    <>
      <h1>Assistant</h1>
      <p className="sub">{project.name}</p>
      <form action={askQuestion} className="ask">
        <input type="hidden" name="projectId" value={project.id} />
        <input name="question" required maxLength={240} defaultValue={question} placeholder="Ask about this project" aria-label="Question" />
        <button className="primary" type="submit">
          Ask
        </button>
      </form>
      {sources.length > 0 ? <p className="hint">{sources.join(" · ")}</p> : <p>Import a file to ask about it.</p>}
      {answer ? <AnswerCard answer={answer} base={`/projects/${project.id}/assistant`} /> : null}
      {answer && question && (role === "admin" || role === "member") ? (
        <SaveChart projectId={project.id} question={question} dashboards={project.dashboards} />
      ) : null}
      {!answer && ideas.length > 0 ? (
        <div className="followups">
          {ideas.map((line) => (
            <Link key={line} href={`/projects/${project.id}/assistant?q=${encodeURIComponent(line)}`}>
              {line}
            </Link>
          ))}
        </div>
      ) : null}
    </>
  );
}
