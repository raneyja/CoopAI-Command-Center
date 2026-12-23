"use client";

import Link from "next/link";
import { useState } from "react";
import { DeleteSource } from "@/components/DeleteSource";
import { sourceStateLabel } from "@/lib/quality";
import { sortSources, uploadStamp, type SourceGroup } from "@/lib/sources";

export function SourceGroups({
  projectId,
  timeZone,
  canImport,
  groups,
}: {
  projectId: string;
  timeZone: string;
  canImport: boolean;
  groups: SourceGroup[];
}) {
  return (
    <>
      {groups.map((group) => (
        <SourceGroupCard key={group.tool} projectId={projectId} timeZone={timeZone} canImport={canImport} group={group} />
      ))}
    </>
  );
}

function SourceGroupCard({
  projectId,
  timeZone,
  canImport,
  group,
}: {
  projectId: string;
  timeZone: string;
  canImport: boolean;
  group: SourceGroup;
}) {
  const [recent, setRecent] = useState<"top" | "bottom">("top");
  const rows = sortSources(group.rows, recent);
  return (
    <section className="card source-group">
      <div className="source-group-top">
        <h2>{group.tool}</h2>
        <label className="entry source-sort">
          <span>Sort</span>
          <select value={recent} onChange={(event) => setRecent(event.target.value === "bottom" ? "bottom" : "top")} aria-label={`Sort ${group.tool}`}>
            <option value="top">Recent at the top</option>
            <option value="bottom">Recent at the bottom</option>
          </select>
        </label>
      </div>
      <table className="sheet">
        <thead>
          <tr>
            <th>Name</th>
            <th>Upload date</th>
            <th>Upload time</th>
            <th>Records</th>
            <th>Status</th>
            {canImport ? <th /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const stamp = uploadStamp(row.acceptedAt, timeZone);
            return (
              <tr key={row.id}>
                <td data-label="Name">
                  <Link href={`/projects/${projectId}/sources/${row.id}/history`}>{row.name}</Link>
                </td>
                <td data-label="Upload date">{stamp.day}</td>
                <td data-label="Upload time">{stamp.time}</td>
                <td data-label="Records">{row.count}</td>
                <td data-label="Status">
                  <span className={row.state === "current" ? "pill ok" : "pill warn"}>{sourceStateLabel(row.state)}</span>
                </td>
                {canImport ? (
                  <td data-label="">
                    <DeleteSource projectId={projectId} datasetId={row.id} />
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
