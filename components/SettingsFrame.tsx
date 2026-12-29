import Link from "next/link";
import { customerSeat } from "@/lib/store";
import { currentViewer } from "@/lib/viewer";

const TABS = [
  ["general", "General", ""],
  ["locations", "Locations", "/locations"],
  ["trades", "Trades", "/trades"],
  ["companies", "Companies", "/companies"],
  ["members", "Members", "/members"],
] as const;

export async function SettingsFrame({
  projectId,
  projectName,
  tab,
  title = "Project settings",
  lede,
  children,
}: {
  projectId: string;
  projectName: string;
  tab: (typeof TABS)[number][0];
  title?: string;
  lede?: string;
  children: React.ReactNode;
}) {
  const viewer = await currentViewer();
  const seat = viewer ? await customerSeat(viewer.stage, viewer) : null;
  const tabs = seat?.legacy === false ? TABS.filter(([id]) => id !== "members") : TABS;
  return (
    <>
      <h1>{title}</h1>
      <p className="sub">{lede ?? projectName}</p>
      <nav className="tabs">
        {tabs.map(([id, label, suffix]) => (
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
