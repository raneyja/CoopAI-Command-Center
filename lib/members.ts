import { cleanName } from "./locations";
import type { Fail, Member, Ok, Person, Project, Role } from "./types";

export function cleanEmail(value: string) {
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 120);
}

export function emailKey(value: string) {
  return cleanEmail(value).toLowerCase();
}

export function usableEmail(value: string) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailKey(value));
}

export function personLines(value: string) {
  const lines: { name: string; email: string }[] = [];
  for (const line of value.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const at = line.lastIndexOf(",");
    if (at < 0) {
      lines.push({ name: cleanName(line), email: "" });
      continue;
    }
    lines.push({
      name: cleanName(line.slice(0, at)),
      email: cleanEmail(line.slice(at + 1)),
    });
  }
  return lines;
}

export function isRole(value: string): value is Role {
  return value === "admin" || value === "member" || value === "viewer";
}

export function roleLabel(role: Role) {
  if (role === "admin") return "Admin";
  if (role === "member") return "Member";
  return "Viewer";
}

export function findMember(members: Member[], person: Person) {
  const email = emailKey(person.email);
  if (person.sub) {
    const bySub = members.find((member) => member.sub && member.sub === person.sub);
    if (bySub) return bySub;
  }
  if (!email) return undefined;
  return members.find((member) => emailKey(member.email) === email && (!member.sub || member.sub === person.sub));
}

export function displayName(person: Person) {
  return cleanName(person.name) || cleanEmail(person.email) || "Signed in";
}

export function inviteMember(
  project: Project,
  input: { id: string; name: string; email: string; role: string; actor: Person },
): Ok | Fail {
  const gate = requireAdmin(project, input.actor);
  if (!gate.ok) return gate;
  const name = cleanName(input.name);
  if (!name) return { ok: false, code: "need-person-name" };
  if (name.length > 80) return { ok: false, code: "short-name" };
  const email = cleanEmail(input.email);
  if (!email) return { ok: false, code: "need-email" };
  if (!usableEmail(email)) return { ok: false, code: "bad-email" };
  if (!isRole(input.role)) return { ok: false, code: "bad-role" };
  if (project.members.some((member) => emailKey(member.email) === emailKey(email))) {
    return { ok: false, code: "dup-person" };
  }
  project.members.push({ id: input.id, sub: "", email, name, role: input.role });
  return { ok: true };
}

export function renameMember(
  project: Project,
  input: { memberId: string; name: string; actor: Person },
): Ok | Fail {
  const gate = requireAdmin(project, input.actor);
  if (!gate.ok) return gate;
  const member = project.members.find((item) => item.id === input.memberId);
  if (!member) return { ok: false, code: "missing-person" };
  const name = cleanName(input.name);
  if (!name) return { ok: false, code: "need-person-name" };
  if (name.length > 80) return { ok: false, code: "short-name" };
  const taken = project.members.some(
    (item) => item.id !== member.id && cleanName(item.name).toLowerCase() === name.toLowerCase(),
  );
  if (taken) return { ok: false, code: "dup-member-name" };
  member.name = name;
  return { ok: true };
}

export function setMemberRole(
  project: Project,
  input: { memberId: string; role: string; actor: Person },
): Ok | Fail {
  const gate = requireAdmin(project, input.actor);
  if (!gate.ok) return gate;
  const member = project.members.find((item) => item.id === input.memberId);
  if (!member) return { ok: false, code: "missing-person" };
  if (!isRole(input.role)) return { ok: false, code: "bad-role" };
  if (member.role === "admin" && input.role !== "admin" && adminCount(project) === 1) {
    return { ok: false, code: "need-admin" };
  }
  member.role = input.role;
  return { ok: true };
}

export function removeMember(project: Project, input: { memberId: string; actor: Person }): Ok | Fail {
  const gate = requireAdmin(project, input.actor);
  if (!gate.ok) return gate;
  const member = project.members.find((item) => item.id === input.memberId);
  if (!member) return { ok: false, code: "missing-person" };
  if (member.role === "admin" && adminCount(project) === 1) {
    return { ok: false, code: "need-admin" };
  }
  project.members = project.members.filter((item) => item.id !== member.id);
  return { ok: true };
}

export function requireAdmin(project: Project, actor: Person): Ok | Fail {
  const member = findMember(project.members, actor);
  if (!member) return { ok: false, code: "missing-project" };
  if (member.role !== "admin") return { ok: false, code: "admin-only" };
  return { ok: true };
}

export function requireImporter(project: Project, actor: Person): Ok | Fail {
  const member = findMember(project.members, actor);
  if (!member) return { ok: false, code: "missing-project" };
  if (member.role === "viewer") return { ok: false, code: "import-role" };
  return { ok: true };
}

function adminCount(project: Project) {
  return project.members.filter((member) => member.role === "admin").length;
}
