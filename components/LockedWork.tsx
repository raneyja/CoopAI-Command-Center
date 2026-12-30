import { Shell } from "@/components/Shell";

export function LockedWork({
  viewerName,
  sentence,
  operatorHref,
}: {
  viewerName: string;
  sentence: string;
  operatorHref?: string;
}) {
  return (
    <Shell viewerName={viewerName} projects={[]} hideWork operatorHref={operatorHref}>
      <h1>{sentence}</h1>
    </Shell>
  );
}
