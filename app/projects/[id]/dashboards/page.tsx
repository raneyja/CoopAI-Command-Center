import { requireProject } from "@/lib/project-page";

export default async function DashboardsPage({ params }: { params: Promise<{ id: string }> }) {
  const project = await requireProject((await params).id);
  if (!project) return null;
  return (
    <>
      <h1>Dashboards</h1>
      <p className="sub">{project.name}</p>
      <section className="card">
        <p>No dashboards on this project.</p>
      </section>
    </>
  );
}
