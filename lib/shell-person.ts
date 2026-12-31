export function seatWord(role: string | null | undefined) {
  if (role === "admin") return "Admin";
  if (role === "standard") return "Standard user";
  return undefined;
}

export function shellPerson(
  viewer: { name: string; email: string } | null | undefined,
  role?: string,
) {
  return {
    viewerName: viewer?.name ?? "",
    viewerEmail: viewer?.email ?? "",
    viewerRole: role,
  };
}
