import { SettingsFrame } from "@/components/SettingsFrame";
import { requireProject } from "@/lib/project-page";

export default async function CompaniesPage({ params }: { params: Promise<{ id: string }> }) {
  const project = await requireProject((await params).id);
  if (!project) return null;
  return (
    <SettingsFrame projectId={project.id} projectName={project.name} tab="companies">
      <section className="card">
        <h2>Companies</h2>
        {project.companies.length === 0 ? (
          <p>No companies on this project.</p>
        ) : (
          <ul className="tree">
            {project.companies.map((company) => (
              <li className="place" key={company}>
                <strong>{company}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>
    </SettingsFrame>
  );
}
