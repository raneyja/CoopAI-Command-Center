import Link from "next/link";

const TABS = [
  ["general", "General", ""],
  ["locations", "Locations", "/locations"],
  ["trades", "Trades", "/trades"],
  ["companies", "Companies", "/companies"],
  ["members", "Members", "/members"],
] as const;

export function SettingsFrame({
  projectId,
  projectName,
  tab,
  children,
}: {
  projectId: string;
  projectName: string;
  tab: (typeof TABS)[number][0];
  children: React.ReactNode;
}) {
  return (
    <>
      <h1>Project settings</h1>
      <p className="sub">{projectName}</p>
      <nav className="tabs">
        {TABS.map(([id, label, suffix]) => (
          <Link
            key={id}
            className={id === tab ? "active" : undefined}
            href={`/projects/${projectId}/settings${suffix}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </>
  );
}
