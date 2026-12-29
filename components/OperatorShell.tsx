"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

export function OperatorShell({
  viewerName,
  children,
}: {
  viewerName: string;
  children: React.ReactNode;
}) {
  const path = usePathname();
  useEffect(() => {
    const box = document.getElementById("nav-toggle") as HTMLInputElement | null;
    if (box) box.checked = false;
  }, [path]);

  const crumb = path.startsWith("/operator/operators")
    ? "Operators"
    : path.startsWith("/operator/customers/")
      ? "Customer"
      : "Customers";

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link className="brand" href="/operator">
          CoopAI
        </Link>
        <div className="side-scroll">
          <Link className={path === "/operator" || path.startsWith("/operator/customers/") ? "nav-link active" : "nav-link"} href="/operator">
            Customers
          </Link>
          <Link className={path.startsWith("/operator/operators") ? "nav-link active" : "nav-link"} href="/operator/operators">
            Operators
          </Link>
          <Link className="nav-link" href="/">
            Portfolio
          </Link>
        </div>
        <div className="side-foot">
          <div>{viewerName}</div>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <label className="menu-button" htmlFor="nav-toggle" aria-label="Menu">
            <span />
            <span />
            <span />
          </label>
          <div className="crumb">{crumb}</div>
          <div className="top-meta">{viewerName ? <span className="viewer-name">{viewerName}</span> : null}</div>
        </header>
        <div className="content">{children}</div>
      </div>
    </div>
  );
}
