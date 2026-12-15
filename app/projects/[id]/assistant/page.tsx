import { requireProject } from "@/lib/project-page";

export default async function AssistantPage({ params }: { params: Promise<{ id: string }> }) {
  const project = await requireProject((await params).id);
  if (!project) return null;
  return (
    <>
      <h1>Assistant</h1>
      <p className="sub">{project.name}</p>
      <section className="card">
        <p>Nothing to ask about yet.</p>
      </section>
    </>
  );
}
