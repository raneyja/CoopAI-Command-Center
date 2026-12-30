export function doorLogWhat(action: string, what: string) {
  if (action === "file-import" || what.startsWith("Imported ")) return "Imported a file";
  if (action === "mapping-change" || what.startsWith("Changed the mapping")) return "Changed a mapping";
  return what;
}
