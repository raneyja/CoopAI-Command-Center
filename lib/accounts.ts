import { displayName, emailKey } from "./members";
import { sql } from "./db";
import type { Customer, Dashboard, Person, Project } from "./types";

export type AccountRow = {
  id: string;
  email: string;
  name: string;
};

export type AccountConflict = {
  kind: "id-without-email" | "two-ids-for-email" | "missing-founder" | "email-without-id";
  detail: string;
};

export type AccountStore = {
  projects: Project[];
  customers?: Customer[];
  dashboards?: Dashboard[];
  founder?: Person;
  operators?: Person[];
  accounts?: AccountRow[];
};

export function accountPreflight(store: AccountStore) {
  const conflicts: AccountConflict[] = [];
  const people = listedPeople(store);
  if (!store.founder || !(store.founder.sub || emailKey(store.founder.email ?? ""))) {
    conflicts.push({ kind: "missing-founder", detail: "No founder is stored." });
  }
  const byEmail = new Map<string, Set<string>>();
  for (const person of people) {
    const email = emailKey(person.email);
    const id = person.sub.trim();
    if (id && !email) conflicts.push({ kind: "id-without-email", detail: id });
    if (!id && email) conflicts.push({ kind: "email-without-id", detail: email });
    if (!email) continue;
    const ids = byEmail.get(email) ?? new Set<string>();
    if (id) ids.add(id);
    byEmail.set(email, ids);
  }
  for (const [email, ids] of byEmail) {
    if (ids.size > 1) conflicts.push({ kind: "two-ids-for-email", detail: email });
  }
  return {
    ok: conflicts.every((item) => item.kind === "email-without-id"),
    conflicts,
  };
}

export function resolveSafeAccountConflicts(store: AccountStore) {
  return populateAccounts(store);
}

export function emailAccountBlocked(store: AccountStore, email: string) {
  const key = emailKey(email);
  if (!key) return true;
  const ids = new Set<string>();
  for (const person of listedPeople(store)) {
    if (emailKey(person.email) !== key) continue;
    if (person.sub.trim()) ids.add(person.sub.trim());
  }
  return ids.size > 1;
}

export function founderRecordProblem(store: AccountStore) {
  if (!store.founder || !(store.founder.sub || emailKey(store.founder.email ?? ""))) {
    return "The founder record is missing, so CoopAI sign-in cannot match it.";
  }
  if (!emailKey(store.founder.email ?? "")) {
    return "The founder record has no email, so CoopAI sign-in cannot match it.";
  }
  if (emailAccountBlocked(store, store.founder.email ?? "")) {
    return "The founder email is stored with two different ids, so CoopAI sign-in cannot match it.";
  }
  return "";
}

export function cutoverBlocked(store: AccountStore) {
  return !accountPreflight(store).ok;
}

export function populateAccounts(store: AccountStore) {
  let changed = false;
  store.accounts = Array.isArray(store.accounts) ? store.accounts : [];
  const people = listedPeople(store);
  for (const person of people) {
    const email = emailKey(person.email);
    if (!email) continue;
    const byEmail = store.accounts.find((item) => emailKey(item.email) === email);
    if (!person.sub.trim()) {
      if (!byEmail) {
        store.accounts.push({ id: crypto.randomUUID(), email, name: person.name || "" });
        changed = true;
      } else if (person.name && byEmail.name !== person.name) {
        byEmail.name = person.name;
        changed = true;
      }
      continue;
    }
    if (byEmail && byEmail.id !== person.sub) {
      const oldId = byEmail.id;
      const oldIdHeld = people.some((item) => item.sub.trim() === oldId);
      if (!oldIdHeld) {
        byEmail.id = person.sub;
        byEmail.name = person.name || byEmail.name;
        changed = true;
      }
      continue;
    }
    const taken = store.accounts.find((item) => emailKey(item.email) === email && item.id !== person.sub);
    if (taken) continue;
    const current = store.accounts.find((item) => item.id === person.sub);
    if (!current) {
      store.accounts.push({ id: person.sub, email, name: person.name || "" });
      changed = true;
    } else {
      if (emailKey(current.email) !== email) {
        current.email = email;
        changed = true;
      }
      if (person.name && current.name !== person.name) {
        current.name = person.name;
        changed = true;
      }
    }
  }
  if (pinLegacyDashboards(store)) changed = true;
  return changed;
}

export function pinLegacyDashboards(store: AccountStore) {
  let changed = false;
  const people = listedPeople(store).filter((person) => person.sub.trim());
  for (const dashboard of allDashboards(store)) {
    if (dashboard.ownerSub) continue;
    const matches = people.filter((person) => displayName(person) === dashboard.owner);
    const ids = [...new Set(matches.map((person) => person.sub))];
    if (ids.length === 1) {
      dashboard.ownerSub = ids[0];
      changed = true;
    }
  }
  return changed;
}

type AccountQuery = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

export async function persistAccounts(accounts: AccountRow[], query: AccountQuery = sql) {
  if (process.env.COOPAI_STORE) return;
  await query(
    `create table if not exists coopai_accounts (
      id text primary key,
      email text not null unique,
      name text not null default '',
      created_at timestamptz not null default now()
    )`,
  );
  for (const account of accounts) {
    await query(
      `update coopai_accounts
          set id = $1, name = $3
        where email = $2
          and id <> $1
          and not exists (select 1 from coopai_accounts held where held.id = $1)`,
      [account.id, account.email, account.name],
    );
    await query(
      `insert into coopai_accounts (id, email, name) values ($1, $2, $3)
       on conflict (id) do update set email = excluded.email, name = excluded.name`,
      [account.id, account.email, account.name],
    );
  }
}

export async function readAccounts() {
  if (process.env.COOPAI_STORE) return [] as AccountRow[];
  await sql(
    `create table if not exists coopai_accounts (
      id text primary key,
      email text not null unique,
      name text not null default '',
      created_at timestamptz not null default now()
    )`,
  );
  return sql<AccountRow>("select id, email, name from coopai_accounts order by email");
}

export async function accountByEmail(email: string) {
  const key = emailKey(email);
  if (!key) return null;
  if (process.env.COOPAI_STORE) return null;
  const rows = await sql<AccountRow>("select id, email, name from coopai_accounts where email = $1", [key]);
  return rows[0] ?? null;
}

function listedPeople(store: AccountStore) {
  const people: { sub: string; email: string; name: string }[] = [];
  if (store.founder) people.push(store.founder);
  for (const operator of store.operators ?? []) people.push(operator);
  for (const customer of store.customers ?? []) {
    for (const person of customer.people ?? []) people.push(person);
  }
  for (const project of store.projects ?? []) {
    for (const member of project.members ?? []) people.push(member);
  }
  for (const customer of store.customers ?? []) {
    for (const invite of customer.invites ?? []) {
      if (invite.email) people.push({ sub: "", email: invite.email, name: invite.name || "" });
    }
  }
  return people;
}

function allDashboards(store: AccountStore) {
  const boards = [...(store.dashboards ?? [])];
  for (const project of store.projects ?? []) boards.push(...(project.dashboards ?? []));
  return boards;
}
