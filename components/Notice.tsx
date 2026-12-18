import { noticeText } from "@/lib/notices";

export function Notice({
  n,
  name,
  child,
  parent,
  structure,
  added,
  skipped,
  what,
}: {
  n?: string;
  name?: string;
  child?: string;
  parent?: string;
  structure?: string;
  added?: string;
  skipped?: string;
  what?: string;
}) {
  const text = noticeText({ n, name, child, parent, structure, added, skipped, what });
  if (!text) return null;
  return (
    <p className="notice" role="alert">
      {text}
    </p>
  );
}

export function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
