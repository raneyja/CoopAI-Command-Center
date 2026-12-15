import { SettingsFrame } from "@/components/SettingsFrame";
import { requireProject } from "@/lib/project-page";

export default async function TradesPage({ params }: { params: Promise<{ id: string }> }) {
  const project = await requireProject((await params).id);
  if (!project) return null;
  return (
    <SettingsFrame projectId={project.id} projectName={project.name} tab="trades">
      <section className="card">
        <h2>Trades</h2>
        {project.trades.length === 0 ? (
          <p>No trades on this project.</p>
        ) : (
          <ul className="tree">
            {project.trades.map((trade) => (
              <li className="place" key={trade}>
                <strong>{trade}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>
    </SettingsFrame>
  );
}
