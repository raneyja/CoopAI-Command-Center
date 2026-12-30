"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { RecentChats } from "@/components/RecentChats";
import type { RailChat } from "@/lib/recent-chats";

type ProjectLink = { id: string; name: string };

export function Shell({
  viewerName,
  viewerRole,
  projects,
  project,
  chats = [],
  hideSources = false,
  hideWork = false,
  peopleHref,
  logHref,
  operatorHref,
  children,
}: {
  viewerName: string;
  viewerRole?: string;
  projects: ProjectLink[];
  project?: ProjectLink;
  chats?: RailChat[];
  hideSources?: boolean;
  hideWork?: boolean;
  peopleHref?: string;
  logHref?: string;
  operatorHref?: string;
  children: React.ReactNode;
}) {
  const path = usePathname();
  useEffect(() => {
    const box = document.getElementById("nav-toggle") as HTMLInputElement | null;
    if (box) box.checked = false;
  }, [path]);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      const view = window.visualViewport;
      const height = view?.height ?? window.innerHeight;
      const offset = view?.offsetTop ?? 0;
      root.style.setProperty("--app-height", `${Math.round(height)}px`);
      root.style.setProperty("--app-offset", `${Math.round(offset)}px`);
      const keyboard = window.innerHeight - height > 80 || offset > 40;
      root.classList.toggle("keyboard-open", keyboard);
    };
    sync();
    window.visualViewport?.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      window.visualViewport?.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      root.classList.remove("keyboard-open");
    };
  }, []);

  const section = sectionName(path);
  const crumb = hideWork ? "" : project ? crumbFor(project.name, path, Boolean(peopleHref)) : "Projects";

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link className="brand" href="/">
          CoopAI
        </Link>
        <div className="side-scroll">
          {hideWork ? (
            operatorHref ? (
              <Link className="nav-link" href={operatorHref}>
                Operator
              </Link>
            ) : null
          ) : (
            <>
              <Link className={path === "/" ? "nav-link active" : "nav-link"} href="/">
                Portfolio
              </Link>
              {project ? null : (
                <a className="nav-link" href="/">
                  New chat
                </a>
              )}
              {project ? null : (
                <Link className={path.startsWith("/dashboards") ? "nav-link active" : "nav-link"} href="/dashboards">
                  Dashboards
                </Link>
              )}
              {project || !peopleHref ? null : (
                <Link className={path.startsWith("/people") ? "nav-link active" : "nav-link"} href={peopleHref}>
                  People
                </Link>
              )}
              {project || !logHref ? null : (
                <Link className={path.startsWith("/log") ? "nav-link active" : "nav-link"} href={logHref}>
                  Log
                </Link>
              )}
              {project || !operatorHref ? null : (
                <Link className="nav-link" href={operatorHref}>
                  Operator
                </Link>
              )}
              {project ? (
                <>
                  <div className="nav-label">Project</div>
                  <Link className="project-card" href={`/projects/${project.id}/assistant`}>
                    {project.name}
                  </Link>
                  <Link className={linkClass(section, "Assistant")} href={`/projects/${project.id}/assistant`}>
                    Assistant
                  </Link>
                  <a className="nav-link" href={`/projects/${project.id}/assistant`}>
                    New chat
                  </a>
                  <Link className={linkClass(section, "Dashboards")} href={`/projects/${project.id}/dashboards`}>
                    Dashboards
                  </Link>
                  {hideSources ? null : (
                    <>
                      <Link className={linkClass(section, "Sources")} href={`/projects/${project.id}/sources`}>
                        Sources
                      </Link>
                      <Link className={linkClass(section, "Settings")} href={`/projects/${project.id}/settings`}>
                        Settings
                      </Link>
                    </>
                  )}
                  {peopleHref ? (
                    <Link className={path.startsWith("/people") ? "nav-link active" : "nav-link"} href={peopleHref}>
                      People
                    </Link>
                  ) : null}
                  {logHref ? (
                    <Link className={path.startsWith("/log") ? "nav-link active" : "nav-link"} href={logHref}>
                      Log
                    </Link>
                  ) : null}
                  {operatorHref ? (
                    <Link className="nav-link" href={operatorHref}>
                      Operator
                    </Link>
                  ) : null}
                  {viewerName ? <RecentChats chats={chats} base={`/projects/${project.id}/assistant`} /> : null}
                </>
              ) : (
                <>
                  <div className="nav-label">Projects</div>
                  {projects.map((item) => (
                    <Link className="project-link" key={item.id} href={`/projects/${item.id}/assistant`}>
                      {item.name}
                    </Link>
                  ))}
                  {viewerName ? <RecentChats chats={chats} base="/" /> : null}
                </>
              )}
            </>
          )}
        </div>
        {viewerName ? (
          <div className="side-foot">
            <div>{viewerName}</div>
            {viewerRole ? <div className="foot-role">{viewerRole}</div> : null}
            <form method="post" action="/api/sign-out">
              <button className="ghost" type="submit">
                Sign out
              </button>
            </form>
          </div>
        ) : (
          <div className="side-foot" />
        )}
      </aside>
      <div className="main">
        <header className="topbar">
          <label className="menu-button" htmlFor="nav-toggle" aria-label="Menu">
            <span />
            <span />
            <span />
          </label>
          <div className="crumb">
            {project ? (
              <>
                <span className="crumb-phone">{project.name}</span>
                <span className="crumb-desk">{crumb}</span>
              </>
            ) : (
              crumb
            )}
          </div>
          <div className="top-meta">
            {hideWork ? null : (
              <details className="help">
                <summary>Help</summary>
                <p>Portfolio lists every project. Open one for its places, questions, and dashboards.</p>
              </details>
            )}
            {viewerName ? <span className="viewer-name">{viewerName}</span> : null}
          </div>
        </header>
        <div className="content">{children}</div>
      </div>
    </div>
  );
}

function sectionName(path: string) {
  if (path.includes("/dashboards")) return "Dashboards";
  if (path.includes("/sources")) return "Sources";
  if (path.includes("/settings")) return "Settings";
  return "Assistant";
}

function crumbFor(projectName: string, path: string, customerPeople: boolean) {
  if (path.includes("/settings/locations")) return `${projectName} / Settings / Locations`;
  if (path.includes("/settings/trades")) return `${projectName} / Settings / Trades`;
  if (path.includes("/settings/companies")) return `${projectName} / Settings / Companies`;
  if (path.includes("/settings/members")) return customerPeople ? `${projectName} / Settings` : `${projectName} / Settings / Members`;
  if (path.includes("/sources/import/columns")) return `${projectName} / Sources / Match columns`;
  if (path.includes("/sources/import/values")) return `${projectName} / Sources / Match values`;
  if (path.includes("/sources/import/review")) return `${projectName} / Sources / Review`;
  if (path.includes("/sources/import")) return `${projectName} / Sources / Import file`;
  if (path.includes("/history")) return `${projectName} / Sources / History`;
  if (path.includes("/quality")) return `${projectName} / Sources / Quality`;
  if (path.includes("/dashboards/")) return `${projectName} / Dashboards`;
  if (path.includes("/evidence")) return `${projectName} / Record`;
  return `${projectName} / ${sectionName(path)}`;
}

function linkClass(section: string, name: string) {
  return section === name ? "nav-link active" : "nav-link";
}
