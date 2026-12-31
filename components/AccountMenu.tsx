"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

export function AccountMenu({
  name,
  email,
  role,
}: {
  name: string;
  email?: string;
  role?: string;
}) {
  const path = usePathname();
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [path]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="side-foot" ref={root}>
      {open ? (
        <div className="account-menu" id={menuId} role="menu">
          <div className="account-menu-id">
            <div className="account-menu-name">{name}</div>
            {email ? <div className="account-menu-email">{email}</div> : null}
            {role ? <div className="account-menu-role">{role}</div> : null}
          </div>
          <Link className="account-item" href="/account" role="menuitem" onClick={() => setOpen(false)}>
            Account
          </Link>
          <a className="account-item" href="mailto:support@coopai.space" role="menuitem">
            Help
          </a>
          <form method="post" action="/api/sign-out">
            <button className="account-item" type="submit" role="menuitem">
              Sign out
            </button>
          </form>
        </div>
      ) : null}
      <button
        className="account-chip"
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="account-mark" aria-hidden="true">
          {initials(name, email)}
        </span>
        <span className="account-chip-text">
          <span className="account-chip-name">{name}</span>
          {role ? <span className="foot-role">{role}</span> : null}
        </span>
      </button>
    </div>
  );
}

function initials(name: string, email?: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  if (parts[0]) return parts[0].slice(0, 2).toUpperCase();
  return (email?.trim()[0] ?? "?").toUpperCase();
}
