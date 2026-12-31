import { Shell } from "@/components/Shell";

export function LockedWork({ viewerName, sentence }: { viewerName: string; sentence: string }) {
  return (
    <Shell viewerName={viewerName} projects={[]} hideWork>
      <h1>{sentence}</h1>
    </Shell>
  );
}
