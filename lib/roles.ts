import { findCustomerPerson } from "./customers";
import { findMember } from "./members";
import { personHasAccess } from "./people-status";
import type { Customer, CustomerRole, Fail, Ok, Person, Project, Role } from "./types";

export type SeatRole = Role | "standard";

export function usesLegacyRoles(customer: Customer) {
  return customer.legacyRoles !== false;
}

export function isCustomerRole(value: string): value is CustomerRole {
  return value === "admin" || value === "standard";
}

export function customerRole(customer: Customer, person: Person): CustomerRole | null {
  if (usesLegacyRoles(customer)) return null;
  const seat = findCustomerPerson(customer.people, person);
  if (!seat || !personHasAccess(seat)) return null;
  if (seat.role === "standard") return "standard";
  if (seat.role === "admin" || seat.admin) return "admin";
  return null;
}

export function roleOnProject(customer: Customer, project: Project, person: Person): SeatRole | null {
  if (project.customerId !== customer.id) return null;
  if (usesLegacyRoles(customer)) return findMember(project.members, person)?.role ?? null;
  const seat = findCustomerPerson(customer.people, person);
  if (!seat || !personHasAccess(seat)) return null;
  if (seat.role === "admin" || seat.admin) return "admin";
  if (seat.role === "standard" && (seat.projectIds ?? []).includes(project.id)) return "standard";
  return null;
}

export function canCreateOn(customer: Customer, person: Person) {
  if (usesLegacyRoles(customer)) {
    const seat = findCustomerPerson(customer.people, person);
    return Boolean(seat && personHasAccess(seat));
  }
  return customerRole(customer, person) === "admin";
}

export function roleLabelFor(role: SeatRole) {
  if (role === "admin") return "Admin";
  if (role === "member") return "Member";
  if (role === "viewer") return "Viewer";
  return "Standard user";
}

export function mayAdmin(role: SeatRole | null): Ok | Fail {
  if (role === "admin") return { ok: true };
  if (!role) return { ok: false, code: "missing-project" };
  return { ok: false, code: "admin-only" };
}

export function mayImport(role: SeatRole | null): Ok | Fail {
  if (role === "admin" || role === "member") return { ok: true };
  if (!role) return { ok: false, code: "missing-project" };
  return { ok: false, code: "import-role" };
}

export function maySave(role: SeatRole | null) {
  return role === "admin" || role === "member" || role === "standard";
}
