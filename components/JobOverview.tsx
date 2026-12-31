import Link from "next/link";
import React, { type ReactNode } from "react";
import type { JobOverviewData } from "@/lib/job-overview";

export function JobOverview({
  projectId,
  overview,
  canManage,
  projectForm,
  deleteForm,
}: {
  projectId: string;
  overview: JobOverviewData;
  canManage: boolean;
  projectForm: ReactNode;
  deleteForm: ReactNode;
}) {
  return (
    <div className="job-overview">
      <div className="job-facts">
        <div>
          <span className="job-k">Owner</span>
          <strong>{overview.owner}</strong>
        </div>
        <div>
          <span className="job-k">Time zone</span>
          <strong>{overview.timeZone}</strong>
        </div>
        <div>
          <span className="job-k">Places</span>
          <strong>{overview.places}</strong>
        </div>
        <div>
          <span className="job-k">Needs review</span>
          <strong className={overview.reviewCount > 0 ? "job-warn" : undefined}>{overview.review}</strong>
        </div>
      </div>

      <div className="job-split">
        <section className="card">
          <h2>Project</h2>
          {projectForm}
        </section>
        <section className="card">
          <h2>On this job</h2>
          {overview.lists.map((item) => (
            <Link className="job-row" key={item.id} href={item.href}>
              <span>
                <strong>{item.label}</strong>
                <em>{item.summary}</em>
              </span>
              <span className="job-go">Open</span>
            </Link>
          ))}
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h2>Sources</h2>
          <Link className="ghost" href={`/projects/${projectId}/sources`}>
            Manage sources
          </Link>
        </div>
        {overview.sources.length === 0 ? (
          <p>{overview.emptySources}</p>
        ) : (
          overview.sources.map((row) => (
            <div className="job-source" key={row.id}>
              <Link href={`/projects/${projectId}/sources/${row.id}/history`}>{row.name}</Link>
              <span className="job-muted">{row.exportLabel}</span>
              <span className={row.state === "current" ? "pill ok" : "pill warn"}>{row.status}</span>
            </div>
          ))
        )}
      </section>

      {canManage ? (
        <section className="card job-danger">
          <div>
            <h2>Delete this project</h2>
            <p>Removes the project and its places.</p>
          </div>
          {deleteForm}
        </section>
      ) : null}
    </div>
  );
}
