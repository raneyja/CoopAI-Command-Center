import { SettingsFrame } from "@/components/SettingsFrame";
import { requireProject } from "@/lib/project-page";

export default async function MembersPage({ params }: { params: Promise<{ id: string }> }) {
  const project = await requireProject((await params).id);
  if (!project) return null;
  return (
    <SettingsFrame projectId={project.id} projectName={project.name} tab="members">
      <section className="card">
        <h2>Members</h2>
        <p>No people are listed on this project.</p>
      </section>
    </SettingsFrame>
  );
}
