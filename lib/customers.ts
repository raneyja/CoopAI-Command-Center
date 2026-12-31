import { emailKey } from "./members";
import { keepCustomerAccount } from "./operators";
import { personHasAccess, personHoldsCustomer } from "./people-status";
import type { Customer, CustomerPerson, Dashboard, Person, Project } from "./types";

export const TEST_CUSTOMER_ID = "coopai-test";
export const TEST_CUSTOMER_NAME = "CoopAI test customer";

export type CustomerChat = {
  id: string;
  projectId: string;
  owner: string;
  customerId?: string;
  turns: unknown[];
};

export type CustomerStore = {
  projects: Project[];
  customers?: Customer[];
  questions?: string[];
  dashboards?: Dashboard[];
  chats?: CustomerChat[];
  portfolio?: { customerId: string; questions: string[] }[];
};

export function findCustomerPerson(people: CustomerPerson[], person: Person) {
  if (person.sub) {
    const bySub = people.find((item) => item.sub && item.sub === person.sub);
    if (bySub) return bySub;
  }
  const email = emailKey(person.email);
  if (!email) return undefined;
  return people.find((item) => emailKey(item.email) === email && (!item.sub || item.sub === person.sub));
}

export function customerFor(customers: Customer[], person: Person) {
  return (
    customers.find((customer) => {
      const seat = findCustomerPerson(customer.people, person);
      return Boolean(seat && personHasAccess(seat));
    }) ?? null
  );
}

export function customerHolding(customers: Customer[], person: Person) {
  return (
    customers.find((customer) => {
      const seat = findCustomerPerson(customer.people, person);
      return Boolean(seat && personHoldsCustomer(seat));
    }) ?? null
  );
}

export function customerHoldingEmail(customers: Customer[], email: string) {
  const key = emailKey(email);
  if (!key) return null;
  return (
    customers.find((customer) =>
      customer.people.some((seat) => emailKey(seat.email) === key && personHoldsCustomer(seat)),
    ) ?? null
  );
}

export function emailHasCustomerSeat(customers: Customer[], email: string) {
  const key = emailKey(email);
  if (!key) return false;
  return customers.some((customer) => customer.people.some((seat) => emailKey(seat.email) === key));
}

export function personOnCustomer(customers: Customer[], person: Person, customerId: string) {
  const customer = customerFor(customers, person);
  return Boolean(customer && customer.id === customerId);
}

export function projectOnCustomer(project: Project, customerId: string) {
  return Boolean(customerId) && project.customerId === customerId;
}

export function keepCustomers(store: CustomerStore) {
  let changed = false;
  if (!Array.isArray(store.customers)) {
    store.customers = [];
    changed = true;
  }
  if (!Array.isArray(store.portfolio)) {
    store.portfolio = [];
    changed = true;
  }
  const customers = store.customers;
  const needsTestCustomer =
    store.projects.some((project) => !project.customerId) ||
    (store.dashboards ?? []).some((dashboard) => !dashboard.customerId) ||
    (store.chats ?? []).some((chat) => !chat.customerId) ||
    ((store.questions ?? []).length > 0 && store.portfolio.length === 0);
  let testCustomer = customers.find((customer) => customer.id === TEST_CUSTOMER_ID);
  if (needsTestCustomer && !testCustomer) {
    testCustomer = { id: TEST_CUSTOMER_ID, name: TEST_CUSTOMER_NAME, people: [], legacyRoles: true };
    customers.push(testCustomer);
    changed = true;
  }
  if (testCustomer) {
    for (const project of store.projects) {
      if (!project.customerId) {
        project.customerId = testCustomer.id;
        changed = true;
      }
    }
    for (const dashboard of store.dashboards ?? []) {
      if (!dashboard.customerId) {
        dashboard.customerId = testCustomer.id;
        changed = true;
      }
    }
    for (const chat of store.chats ?? []) {
      if (!chat.customerId) {
        chat.customerId = chatCustomerId(store, chat) || testCustomer.id;
        changed = true;
      }
    }
    if ((store.questions ?? []).length > 0) {
      const bag = portfolioBag(store, testCustomer.id);
      for (const question of store.questions ?? []) {
        if (!bag.questions.includes(question)) bag.questions.push(question);
      }
      store.questions = [];
      changed = true;
    }
  }
  for (const project of store.projects) {
    const customer = customers.find((item) => item.id === project.customerId);
    if (!customer) continue;
    for (const member of project.members) {
      if (placePerson(customers, customer, member)) changed = true;
    }
  }
  for (const customer of customers) {
    if (keepCustomerAccount(customer)) changed = true;
  }
  return changed;
}

export function placePerson(customers: Customer[], customer: Customer, person: { sub?: string; email?: string; name?: string }) {
  const next = {
    sub: person.sub ?? "",
    email: person.email ?? "",
    name: person.name ?? "",
  };
  if (!next.sub && !emailKey(next.email)) return false;
  const current = customerHoldingEmail(customers, next.email) ?? customerHolding(customers, { sub: next.sub, email: next.email, name: next.name });
  if (current && current.id !== customer.id) return false;
  const existing = findCustomerPerson(customer.people, { sub: next.sub, email: next.email, name: next.name });
  if (existing) {
    let changed = false;
    if (next.sub && !existing.sub) {
      existing.sub = next.sub;
      changed = true;
    }
    if (next.email && !existing.email) {
      existing.email = next.email;
      changed = true;
    }
    if (next.name && !existing.name) {
      existing.name = next.name;
      changed = true;
    }
    return changed;
  }
  customer.people.push(next);
  return true;
}

export function portfolioBag(store: CustomerStore, customerId: string) {
  if (!store.portfolio) store.portfolio = [];
  let bag = store.portfolio.find((item) => item.customerId === customerId);
  if (!bag) {
    bag = { customerId, questions: [] };
    store.portfolio.push(bag);
  }
  if (!Array.isArray(bag.questions)) bag.questions = [];
  return bag;
}

export function customerDashboards(store: CustomerStore, customerId: string) {
  if (!store.dashboards) store.dashboards = [];
  return store.dashboards.filter((dashboard) => dashboard.customerId === customerId);
}

function chatCustomerId(store: CustomerStore, chat: CustomerChat) {
  if (!chat.projectId) return "";
  return store.projects.find((project) => project.id === chat.projectId)?.customerId ?? "";
}
