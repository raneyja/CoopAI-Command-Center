import { inviteExpired } from "./invite";
import type { Customer, CustomerInvite, CustomerPerson, HeldBy, PersonStatus } from "./types";

function isAdminSeat(person: CustomerPerson) {
  if (person.role === "standard") return false;
  return person.role === "admin" || person.admin === true;
}

export function personStatus(person: CustomerPerson): "active" | "suspended" | "revoked" {
  if (person.status === "suspended" || person.status === "revoked") return person.status;
  return "active";
}

export function personHasAccess(person: CustomerPerson) {
  return personStatus(person) === "active";
}

export function personHoldsCustomer(person: CustomerPerson) {
  const status = personStatus(person);
  return status === "active" || status === "suspended";
}

export function inviteStatus(invite: CustomerInvite, now = new Date()): "invited" | "expired" {
  return inviteExpired(invite, now) ? "expired" : "invited";
}

export function statusLabel(status: PersonStatus) {
  if (status === "invited") return "Invited";
  if (status === "suspended") return "Suspended";
  if (status === "revoked") return "Revoked";
  if (status === "expired") return "Expired";
  return "Active";
}

export function heldByVendor(person: CustomerPerson) {
  return person.heldBy === "vendor" && (personStatus(person) === "suspended" || personStatus(person) === "revoked");
}

export function activePeople(customer: Customer) {
  return customer.people.filter(personHasAccess);
}

export function activeAdminCount(customer: Customer) {
  return activePeople(customer).filter(isAdminSeat).length;
}

export function lastActiveAdminBlocked(customer: Customer, person: CustomerPerson) {
  return customer.legacyRoles === false && personHasAccess(person) && isAdminSeat(person) && activeAdminCount(customer) <= 1;
}

export function keepPersonStatus(person: CustomerPerson) {
  let changed = false;
  if (person.status !== "suspended" && person.status !== "revoked" && person.status !== "active") {
    if (person.status) {
      person.status = "active";
      changed = true;
    }
  }
  if (person.heldBy && person.heldBy !== "customer" && person.heldBy !== "vendor") {
    delete person.heldBy;
    changed = true;
  }
  if (personHasAccess(person) && person.heldBy) {
    delete person.heldBy;
    changed = true;
  }
  return changed;
}

export function markHeld(person: CustomerPerson, status: "suspended" | "revoked", heldBy: HeldBy) {
  person.status = status;
  person.heldBy = heldBy;
}

export function markActive(person: CustomerPerson) {
  person.status = "active";
  delete person.heldBy;
}
