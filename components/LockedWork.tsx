import { Shell } from "@/components/Shell";

export function LockedWork({
  viewerName,
  viewerEmail,
  viewerRole,
  sentence,
}: {
  viewerName: string;
  viewerEmail?: string;
  viewerRole?: string;
  sentence: string;
}) {
  return (
    <Shell viewerName={viewerName} viewerEmail={viewerEmail} viewerRole={viewerRole} projects={[]} hideWork>
      <h1>{sentence}</h1>
    </Shell>
  );
}
