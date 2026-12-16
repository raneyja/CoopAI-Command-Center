import Link from "next/link";
import { AnswerCard } from "@/components/AnswerCard";
import { Composer } from "@/components/Composer";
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
  const question = first(query.q) ?? "";
  const answer = question ? await answerFor([project], question) : null;
  const ideas = suggestions([project]);
  const sources = project.datasets.flatMap((dataset) => {
    const current = dataset.versions.find((version) => version.current);
    return current ? [`${dataset.name} · ${longDate(current.exportDate)}`] : [];
  });
  const canSave = role === "admin" || role === "member";

  return (
    <div className="talk">
      <div className="talk-scroll">
        <div className="talk-column">
          {answer ? <AnswerCard answer={answer} base={`/projects/${project.id}/assistant`} conversation /> : null}
        </div>
      </div>
      {!question ? (
        <div className="talk-column talk-above">
          <p className="quiet-line">{sources.length > 0 ? sources.join(" · ") : "Import a file to ask about it."}</p>
          {ideas.length > 0 ? (
            <div className="followups">
              {ideas.map((line) => (
                <Link key={line} href={`/projects/${project.id}/assistant?q=${encodeURIComponent(line)}`}>
                  {line}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      <Composer
        projectId={project.id}
        placeholder="Ask about this project"
        clearHref={`/projects/${project.id}/assistant`}
        canSave={canSave}
        question={question}
        dashboards={project.dashboards}
      />
    </div>
  );
}
