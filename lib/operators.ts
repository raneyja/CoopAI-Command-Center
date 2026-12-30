import { addDays, daysBetween } from "./clock";
import { longDate } from "./import";
import { inviteExpired } from "./invite";
import { emailKey } from "./members";
import { personHasAccess } from "./people-status";
import type { Customer, CustomerInvite, CustomerPerson, Person, Project, Subscription, SubscriptionStatus } from "./types";
import { SUBSCRIPTION_STATUSES } from "./types";

export const FILE_KEEP_DAYS = 90;

export const EMPTY_SUBSCRIPTION: Subscription = {
  startDate: "",
  endDate: "",
  seats: 0,
  status: "active",
};

export function samePerson(left: { sub?: string; email?: string } | null | undefined, right: Person) {
  if (!left) return false;
  if (left.sub && right.sub && left.sub === right.sub) return true;
  const email = emailKey(right.email);
  return Boolean(email) && emailKey(left.email ?? "") === email && (!left.sub || !right.sub || left.sub === right.sub);
}

export function findOperator(operators: Person[], person: Person) {
  return operators.find((item) => samePerson(item, person));
}

export function bindOperator(operators: Person[], person: Person) {
  const existing = findOperator(operators, person);
  if (!existing) return false;
  let changed = false;
  if (person.sub && !existing.sub) {
    existing.sub = person.sub;
    changed = true;
  }
  if (person.email && !existing.email) {
    existing.email = person.email;
    changed = true;
  }
  if (person.name && !existing.name) {
    existing.name = person.name;
    changed = true;
  }
  return changed;
}

export function subscriptionOf(customer: Customer): Subscription {
  const current = customer.subscription;
  if (!current) return { ...EMPTY_SUBSCRIPTION };
  return {
    startDate: current.startDate ?? "",
    endDate: current.endDate ?? "",
    seats: Number.isFinite(current.seats) ? current.seats : 0,
    status: isSubscriptionStatus(current.status) ? current.status : "active",
  };
}

export function isSubscriptionStatus(value: string): value is SubscriptionStatus {
  return (SUBSCRIPTION_STATUSES as readonly string[]).includes(value);
}

export function statusLabel(status: SubscriptionStatus) {
  if (status === "suspended") return "Suspended";
  if (status === "ended") return "Ended";
  return "Active";
}

export function seatWord(seats: number) {
  return seats === 1 ? "1 seat" : `${seats} seats`;
}

export function countWord(count: number, one: string, many: string) {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

export function subscriptionLine(subscription: Subscription) {
  const dates =
    subscription.startDate && subscription.endDate
      ? `${longDate(subscription.startDate)} to ${longDate(subscription.endDate)}`
      : subscription.startDate
        ? `From ${longDate(subscription.startDate)}`
        : subscription.endDate
          ? `Until ${longDate(subscription.endDate)}`
          : "";
  return [dates, statusLabel(subscription.status), seatWord(subscription.seats)].filter(Boolean).join(" · ");
}

export function seatsUsedLine(used: number, bought: number) {
  return bought === 1 ? `${used} of 1 seat used.` : `${used} of ${bought} seats used.`;
}

export function customerLine(input: {
  status: SubscriptionStatus;
  seatsUsed: number;
  seats: number;
  people: number;
  invites: number;
}) {
  return [
    statusLabel(input.status),
    seatsUsedLine(input.seatsUsed, input.seats).replace(/\.$/, ""),
    countWord(input.people, "person", "people"),
    countWord(input.invites, "invite", "invites"),
  ].join(" · ");
}

export function usesSeatLimit(customer: Customer) {
  return customer.id !== "coopai-test" && customer.legacyRoles === false;
}

export function seatsUsed(customer: Customer, now = new Date()) {
  const pending = invitesOf(customer).filter((invite) => !inviteExpired(invite, now)).length;
  const active = customer.people.filter(personHasAccess).length;
  return active + pending;
}

export function seatsBought(customer: Customer) {
  return subscriptionOf(customer).seats;
}

export function seatsFull(customer: Customer, now = new Date()) {
  return usesSeatLimit(customer) && seatsUsed(customer, now) >= seatsBought(customer);
}

export function isCustomerAdmin(person: CustomerPerson) {
  if (person.role === "standard") return false;
  return person.role === "admin" || person.admin === true;
}

export function customerAdminCount(customer: Customer) {
  return customer.people.filter((person) => personHasAccess(person) && isCustomerAdmin(person)).length;
}

export function lastAdminBlocked(customer: Customer, person: CustomerPerson) {
  return customer.legacyRoles === false && personHasAccess(person) && isCustomerAdmin(person) && customerAdminCount(customer) <= 1;
}

export function invitesOf(customer: Customer): CustomerInvite[] {
  return Array.isArray(customer.invites) ? customer.invites : [];
}

export function customerHasAdmin(projects: Project[], customer: Customer) {
  if (customer.people.some((person) => person.admin && personHasAccess(person))) return true;
  const projectIds = new Set(projects.filter((project) => project.customerId === customer.id).map((project) => project.id));
  for (const project of projects) {
    if (!projectIds.has(project.id)) continue;
    if (project.members.some((member) => member.role === "admin")) return true;
  }
  return false;
}

export function skipsSubscriptionLock(customer: Customer) {
  return customer.id === "coopai-test" || customer.legacyRoles !== false;
}

export function endDatePassed(endDate: string, today: string) {
  return Boolean(endDate) && today > endDate;
}

export function lockKind(customer: Customer, today: string): "suspended" | "ended" | null {
  if (skipsSubscriptionLock(customer)) return null;
  const subscription = subscriptionOf(customer);
  if (subscription.status === "suspended") return "suspended";
  if (subscription.status === "ended" || endDatePassed(subscription.endDate, today)) return "ended";
  return null;
}

export function lockSentence(kind: "suspended" | "ended") {
  return kind === "suspended" ? "This subscription is suspended." : "This subscription has ended.";
}

export function endedAccessOn(customer: Customer, today: string) {
  if (lockKind(customer, today) !== "ended") return "";
  if (customer.endedOn) return customer.endedOn;
  const subscription = subscriptionOf(customer);
  if (subscription.status !== "ended" && endDatePassed(subscription.endDate, today)) {
    return addDays(subscription.endDate, 1);
  }
  return today;
}

export function filesDueForDelete(customer: Customer, today: string) {
  if (customer.filesDeleted && lockKind(customer, today) === "ended") return false;
  const stopped = endedAccessOn(customer, today);
  return Boolean(stopped) && daysBetween(stopped, today) >= FILE_KEEP_DAYS;
}

export function keepCustomerAccount(customer: Customer) {
  let changed = false;
  if (!customer.subscription) {
    customer.subscription = { ...EMPTY_SUBSCRIPTION };
    changed = true;
  } else {
    const next = subscriptionOf(customer);
    if (
      customer.subscription.startDate !== next.startDate ||
      customer.subscription.endDate !== next.endDate ||
      customer.subscription.seats !== next.seats ||
      customer.subscription.status !== next.status
    ) {
      customer.subscription = next;
      changed = true;
    }
  }
  if (!Array.isArray(customer.invites)) {
    customer.invites = [];
    changed = true;
  }
  for (const person of customer.people) {
    if (person.status !== "suspended" && person.status !== "revoked" && person.status !== "active" && person.status) {
      person.status = "active";
      changed = true;
    }
    if ((person.status === "suspended" || person.status === "revoked") && person.heldBy !== "customer" && person.heldBy !== "vendor") {
      person.heldBy = "customer";
      changed = true;
    }
    if (person.status !== "suspended" && person.status !== "revoked" && person.heldBy) {
      delete person.heldBy;
      changed = true;
    }
  }
  return changed;
}
