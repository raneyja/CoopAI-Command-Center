import { longDate } from "./import";
import { emailKey } from "./members";
import type { Customer, CustomerInvite, Person, Project, Subscription, SubscriptionStatus } from "./types";
import { SUBSCRIPTION_STATUSES } from "./types";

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

export function customerLine(input: { status: SubscriptionStatus; seats: number; people: number; invites: number }) {
  return [statusLabel(input.status), seatWord(input.seats), countWord(input.people, "person", "people"), countWord(input.invites, "invite", "invites")].join(
    " · ",
  );
}

export function invitesOf(customer: Customer): CustomerInvite[] {
  return Array.isArray(customer.invites) ? customer.invites : [];
}

export function customerHasAdmin(projects: Project[], customer: Customer) {
  if (customer.people.some((person) => person.admin)) return true;
  const projectIds = new Set(projects.filter((project) => project.customerId === customer.id).map((project) => project.id));
  for (const project of projects) {
    if (!projectIds.has(project.id)) continue;
    if (project.members.some((member) => member.role === "admin")) return true;
  }
  return false;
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
  return changed;
}
