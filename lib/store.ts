import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import type { Answer } from "./answer-types";
import type { SavedCall } from "./types";
import { accountPreflight, persistAccounts, populateAccounts } from "./accounts";
import { LOG_KEEP_MONTHS, keepAudit, logLines, personWho, settleInvites, writeAudit } from "./audit";
import { addMonths, clockNow, clockToday } from "./clock";
import { sql, transaction, type Query } from "./db";
import { recordCache } from "./record-cache";
import { applyNameMatches, canonicalName, nameKey } from "./name-match";
import { forgetInRequest, oncePerRequest } from "./request-scope";
import { doxelPlaceKey, matchDoxelPlace, missingDoxelPlaces } from "./doxel-places";
import { applyConfirmedTree, needsConfirmPlaces, needsFirstSchedule } from "./place-setup";
import type { RecommendedPlace } from "./place-setup";
import { applyMissingValues, matchAddedValues, type ConfirmedValue } from "./missing-values";
import { missingSchedulePlaces } from "./schedule-places";
import { addPlace, cleanName, cleanProjectName, fillPlace, finishedPlaceId, listPieces, locationUnconfirmed, removePlace, renamePlace } from "./locations";
import {
  columnGate,
  datasetName,
  fillStoredDates,
  isColumnPick,
  isDateOrder,
  isMeaning,
  missingRequiredHeader,
  reviewImport,
  savedChoices,
  valueRows,
} from "./import";
import {
  TEST_CUSTOMER_ID,
  TEST_CUSTOMER_NAME,
  customerDashboards,
  customerFor,
  customerHolding,
  customerHoldingEmail,
  emailHasCustomerSeat,
  keepCustomers,
  placePerson,
  portfolioBag,
  projectOnCustomer,
} from "./customers";
import { cleanEmail, displayName, emailKey, findMember, inviteMember, isRole, personLines, removeMember, renameMember, setMemberRole, usableEmail } from "./members";
import { hashInviteToken, inviteTokenFromLink, inviteTokenMatches } from "./invite-hash";
import { inviteEmailMatches, inviteExpired, inviteExpiry, newInviteToken } from "./invite";
import { canCreateOn, customerRole, isCustomerRole, mayAdmin, mayImport, maySave, roleOnProject, usesLegacyRoles } from "./roles";
import { sendInviteMail } from "./mail";
import { appPublicOrigin, publishedHost } from "./origin";
import type { AccountRow } from "./accounts";
import {
  bindOperator,
  customerHasAdmin,
  endedAccessOn,
  filesDueForDelete,
  findOperator,
  isSubscriptionStatus,
  keepCustomerAccount,
  lastAdminBlocked,
  lockKind,
  lockSentence,
  samePerson,
  seatsBought,
  seatsFull,
  seatsUsed,
  skipsSubscriptionLock,
  statusLabel,
  subscriptionOf,
  usesSeatLimit,
} from "./operators";
import { heldByVendor, inviteStatus, markActive, markHeld, personHasAccess, personStatus } from "./people-status";
import { doorLogWhat } from "./door";
import { coopaiSignInOn } from "./signin-config";
import { asPreset, distinctTrades, scopeGate, scopeLabel } from "./presets";
import { DEFAULT_TIME_ZONE, isTimeZone, structureById } from "./setup";
import type {
  AuditLine,
  ColumnChoice,
  Added,
  Created,
  Customer,
  Dashboard,
  DataStage,
  Fail,
  ImportDraft,
  Dataset,
  ImportRecord,
  ImportVersion,
  NameKind,
  Ok,
  Person,
  Project,
  Rank,
} from "./types";

type StoredTurn = { question: string; answer: Answer; image?: string };
type StoredChat = { id: string; projectId: string; owner: string; customerId?: string; turns: StoredTurn[] };
type StoreFile = {
  projects: Project[];
  customers?: Customer[];
  questions?: string[];
  dashboards?: Dashboard[];
  chats?: StoredChat[];
  portfolio?: { customerId: string; questions: string[] }[];
  founder?: Person;
  operators?: Person[];
  audit?: AuditLine[];
  accounts?: AccountRow[];
  teamSiteOpened?: boolean;
};

export type RailChat = { id: string; title: string };

/** Which stored versions to load. Without a choice every version of the permitted projects is loaded. */
export type RowChoice = (dataset: Dataset, version: ImportVersion) => boolean;
export const currentRows: RowChoice = (_dataset, version) => version.current;

export async function listProjects(stage: DataStage, person: Person, choice?: RowChoice) {
  return withRows(stage, visibleProjects(await readShell(stage), person), choice);
}

export async function listProjectShells(stage: DataStage, person: Person) {
  return visibleProjects(await readShell(stage), person);
}

export async function canCreateProject(stage: DataStage, person: Person) {
  const store = await readShell(stage);
  const customer = customerFor(store.customers ?? [], person);
  return Boolean(customer && !lockOn(store, person) && canCreateOn(customer, person));
}

export async function customerSeat(stage: DataStage, person: Person) {
  const customer = customerFor((await readShell(stage)).customers ?? [], person);
  if (!customer) return null;
  return {
    legacy: usesLegacyRoles(customer),
    role: customerRole(customer, person),
    id: customer.id,
    name: customer.name,
  };
}

export async function inviteOnly(stage: DataStage, person: Person) {
  return !customerFor((await readShell(stage)).customers ?? [], person);
}

export async function subscriptionLock(stage: DataStage, person: Person) {
  const store = await readShell(stage);
  const kind = lockOn(store, person);
  return kind ? { kind, sentence: lockSentence(kind) } : null;
}

export async function placeOnTestCustomer(stage: DataStage, person: Person): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const customer = testCustomer(store);
    if (customerHolding(store.customers ?? [], person) && customerHolding(store.customers ?? [], person)?.id !== customer.id) {
      return { ok: false, code: "missing-project" };
    }
    placePerson(store.customers ?? [], customer, person);
    if (customer.legacyRoles !== false) migrateTestCustomer(store);
    const seat = customer.people.find((item) => (person.sub && item.sub === person.sub) || emailKey(item.email) === emailKey(person.email));
    const onProject = store.projects.some((project) => project.customerId === customer.id && findMember(project.members, person));
    if (seat && seat.role !== "admin" && !onProject && (seat.projectIds ?? []).length === 0) {
      seat.role = "admin";
      seat.admin = true;
      seat.projectIds = [];
    }
    return { ok: true };
  });
}

export async function addCustomerRecord(
  stage: DataStage,
  input: { name: string; person: Person },
): Promise<Created | Fail> {
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!name) return { ok: false, code: "need-project-name" };
  return update(stage, (store) => {
    if (customerHoldingEmail(store.customers ?? [], input.person.email) || customerHolding(store.customers ?? [], input.person)) {
      return { ok: false, code: "dup-customer" };
    }
    const id = crypto.randomUUID();
    store.customers = store.customers ?? [];
    store.customers.push({
      id,
      name,
      people: [{ sub: input.person.sub, email: input.person.email, name: input.person.name }],
    });
    return { ok: true, id };
  });
}

export async function customerAccountPreflight(stage: DataStage) {
  const store = await readAccountStore(stage);
  return accountPreflight(store);
}

export async function readAccountStore(stage: DataStage) {
  if (process.env.COOPAI_STORE) {
    const store = readFileShell();
    settleStore(store);
    return store;
  }
  return readShell(stage);
}

export async function readSignInPeople(stage: DataStage) {
  const store = await readShell(stage);
  const people: Person[] = [];
  if (store.founder?.email) people.push(store.founder);
  for (const operator of store.operators ?? []) people.push(operator);
  for (const customer of store.customers ?? []) {
    for (const person of customer.people ?? []) {
      if (personHasAccess(person)) people.push(person);
    }
  }
  const invites = (store.customers ?? []).flatMap((customer) => customer.invites ?? []);
  return { people, invites, accounts: store.accounts ?? [] };
}

export async function prepareCustomerAccounts(stage: DataStage) {
  return update(stage, (store) => {
    populateAccounts(store);
    return { ok: true };
  });
}

export async function staffRecord(stage: DataStage, email: string): Promise<Person | null> {
  const store = await readShell(stage);
  keepOperators(store);
  const key = emailKey(email);
  if (!key) return null;
  if (emailKey(store.founder?.email ?? "") === key && store.founder) {
    return { sub: store.founder.sub, email: store.founder.email, name: store.founder.name };
  }
  const operator = (store.operators ?? []).find((item) => emailKey(item.email) === key);
  if (!operator) return null;
  return { sub: operator.sub, email: operator.email, name: operator.name };
}

export async function markTeamSiteOpened(stage: DataStage, staff: Person) {
  return update(stage, (store) => {
    keepOperators(store);
    if (!store.founder || emailKey(store.founder.email ?? "") !== emailKey(staff.email)) return { ok: true };
    store.teamSiteOpened = true;
    return { ok: true };
  });
}

export async function teamSiteOpened(stage: DataStage) {
  const store = await readShell(stage);
  return store.teamSiteOpened === true;
}

export async function ensureFounder(stage: DataStage, person: Person) {
  return update(stage, (store) => {
    keepOperators(store);
    bindSignedIn(store, person);
    if (hasFounder(store)) return { ok: true };
    if (publishedHost()) return { ok: true };
    if (!canBecomeFounder(store, person)) return { ok: true };
    store.founder = { sub: person.sub, email: person.email, name: person.name };
    store.operators = [{ sub: person.sub, email: person.email, name: person.name }];
    return { ok: true };
  });
}

export async function operatorAccess(stage: DataStage, person: Person) {
  await ensureFounder(stage, person);
  const store = await readShell(stage);
  keepOperators(store);
  bindSignedIn(store, person);
  return {
    operator: Boolean(findOperator(store.operators ?? [], person) || samePerson(store.founder, person)),
    founder: samePerson(store.founder, person),
  };
}

export async function listOperatorCustomers(stage: DataStage, person: Person) {
  const access = await operatorAccess(stage, person);
  if (!access.operator) return null;
  const store = await readShell(stage);
  return (store.customers ?? [])
    .map((customer) => ({
      id: customer.id,
      name: customer.name,
      people: customer.people.filter(personHasAccess).length,
      subscription: subscriptionOf(customer),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export async function operatorCustomer(stage: DataStage, person: Person, customerId: string) {
  const access = await operatorAccess(stage, person);
  if (!access.operator) return null;
  const store = await readShell(stage);
  const customer = (store.customers ?? []).find((item) => item.id === customerId);
  if (!customer) return null;
  keepCustomerAccount(customer);
  return {
    id: customer.id,
    name: customer.name,
    people: structuredClone(customer.people),
    invites: (customer.invites ?? []).map((invite) => ({
      id: invite.id,
      name: invite.name,
      email: invite.email,
      role: invite.role,
    })),
    subscription: subscriptionOf(customer),
    seatsUsed: seatsUsed(customer),
    hasAdmin: customerHasAdmin(store.projects, customer),
    founder: access.founder,
  };
}

export async function createCustomerAccount(stage: DataStage, person: Person, name: string): Promise<Created | Fail> {
  const company = name.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!company) return { ok: false, code: "need-company-name" };
  const access = await operatorAccess(stage, person);
  if (!access.operator) return { ok: false, code: "missing-page" };
  return update(stage, (store) => {
    if (!isOperator(store, person)) return { ok: false, code: "missing-page" };
    const id = crypto.randomUUID();
    store.customers = store.customers ?? [];
    store.customers.push({
      id,
      name: company,
      people: [],
      invites: [],
      legacyRoles: false,
      subscription: { startDate: "", endDate: "", seats: 0, status: "active" },
    });
    writeAudit(store, id, person, `Created ${company}`, { action: "customer-create" });
    return { ok: true, id };
  });
}

export async function saveSubscriptionRecord(
  stage: DataStage,
  person: Person,
  customerId: string,
  input: { startDate: string; endDate: string; seats: string; status: string },
): Promise<Ok | Fail> {
  const access = await operatorAccess(stage, person);
  if (!access.operator) return { ok: false, code: "missing-page" };
  const startDate = cleanDate(input.startDate);
  const endDate = cleanDate(input.endDate);
  if (input.startDate.trim() && !startDate) return { ok: false, code: "bad-date" };
  if (input.endDate.trim() && !endDate) return { ok: false, code: "bad-date" };
  if (!isSubscriptionStatus(input.status)) return { ok: false, code: "bad-status" };
  const status = input.status;
  const seats = Number(input.seats);
  if (!Number.isInteger(seats) || seats < 0 || seats > 100000) return { ok: false, code: "bad-seats" };
  return update(stage, (store) => {
    if (!isOperator(store, person)) return { ok: false, code: "missing-page" };
    const customer = (store.customers ?? []).find((item) => item.id === customerId);
    if (!customer) return { ok: false, code: "missing-customer" };
    keepCustomerAccount(customer);
    if (usesSeatLimit(customer) && seats < seatsUsed(customer)) return { ok: false, code: "seats-cut" };
    const previous = subscriptionOf(customer);
    customer.subscription = { startDate, endDate, seats, status };
    if (previous.seats !== seats) writeAudit(store, customer.id, person, `Changed seats to ${seats}`, { action: "seats-change" });
    if (previous.startDate !== startDate) {
      writeAudit(store, customer.id, person, `Changed the start date to ${startDate || "none"}`, { action: "start-date-change" });
    }
    if (previous.endDate !== endDate) {
      writeAudit(store, customer.id, person, `Changed the end date to ${endDate || "none"}`, { action: "end-date-change" });
    }
    if (previous.status !== status) {
      writeAudit(store, customer.id, person, `Changed the subscription to ${statusLabel(status)}`, { action: "subscription-change" });
    }
    return { ok: true };
  });
}

export async function inviteCustomerAdminRecord(
  stage: DataStage,
  person: Person,
  customerId: string,
  input: { name: string; email: string },
  origin = "",
): Promise<Ok | Fail> {
  const access = await operatorAccess(stage, person);
  if (!access.operator) return { ok: false, code: "missing-page" };
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 80);
  const email = cleanEmail(input.email);
  if (!name) return { ok: false, code: "need-person-name" };
  if (!email) return { ok: false, code: "need-email" };
  if (!usableEmail(email)) return { ok: false, code: "bad-email" };
  const token = newInviteToken();
  const sentAt = new Date().toISOString();
  const expiresAt = inviteExpiry(new Date(sentAt));
  const invitedBy = person.name || person.email;
  const stored = await update(stage, (store) => {
    if (!isOperator(store, person)) return { ok: false, code: "missing-page" };
    const customer = (store.customers ?? []).find((item) => item.id === customerId);
    if (!customer) return { ok: false, code: "missing-customer" };
    keepCustomerAccount(customer);
    if (customerHasAdmin(store.projects, customer)) return { ok: false, code: "has-admin" };
    const blocked = inviteBlocked(store, customer, email, "vendor");
    if (blocked) return blocked;
    if (seatsFull(customer)) return { ok: false, code: "seats-used" };
    customer.invites = customer.invites ?? [];
    customer.invites.push({ id: crypto.randomUUID(), name, email, role: "admin", token: hashInviteToken(token), invitedBy, sentAt, expiresAt });
    writeAudit(store, customer.id, person, `Sent an invite to ${email}`, { action: "invite-send", targetEmail: email });
    return { ok: true, company: customer.name };
  });
  if (!stored.ok) return stored;
  const mail = await sendInviteMail({
    name,
    email,
    company: stored.company,
    invitedBy,
    link: confirmLink(origin, token),
  });
  return { ok: true, sent: mail.sent };
}

export async function resendCustomerInviteRecord(
  stage: DataStage,
  person: Person,
  customerId: string,
  inviteId: string,
  origin = "",
): Promise<Ok | Fail> {
  const access = await operatorAccess(stage, person);
  if (!access.operator) return { ok: false, code: "missing-page" };
  const token = newInviteToken();
  const sentAt = new Date().toISOString();
  const expiresAt = inviteExpiry(new Date(sentAt));
  const invitedBy = person.name || person.email;
  const stored = await update(stage, (store) => {
    if (!isOperator(store, person)) return { ok: false, code: "missing-page" };
    const customer = (store.customers ?? []).find((item) => item.id === customerId);
    if (!customer) return { ok: false, code: "missing-customer" };
    keepCustomerAccount(customer);
    const invite = (customer.invites ?? []).find((item) => item.id === inviteId);
    if (!invite) return { ok: false, code: "missing-invite" };
    if (inviteExpired(invite) && seatsFull(customer)) return { ok: false, code: "seats-used" };
    const blocked = inviteBlocked(store, customer, invite.email, "vendor");
    if (blocked && blocked.code !== "dup-invite") return blocked;
    invite.token = hashInviteToken(token);
    invite.invitedBy = invitedBy;
    invite.sentAt = sentAt;
    invite.expiresAt = expiresAt;
    invite.expiredLogged = false;
    writeAudit(store, customer.id, person, `Resent an invite to ${invite.email}`, { action: "invite-resend", targetEmail: invite.email });
    return { ok: true, company: customer.name, email: invite.email, name: invite.name };
  });
  if (!stored.ok) return stored;
  const mail = await sendInviteMail({
    name: stored.name,
    email: stored.email,
    company: stored.company,
    invitedBy,
    link: confirmLink(origin, token),
  });
  return { ok: true, sent: mail.sent };
}

export async function cancelCustomerInviteRecord(
  stage: DataStage,
  person: Person,
  customerId: string,
  inviteId: string,
): Promise<Ok | Fail> {
  const access = await operatorAccess(stage, person);
  if (!access.operator) return { ok: false, code: "missing-page" };
  return update(stage, (store) => {
    if (!isOperator(store, person)) return { ok: false, code: "missing-page" };
    const customer = (store.customers ?? []).find((item) => item.id === customerId);
    if (!customer) return { ok: false, code: "missing-customer" };
    keepCustomerAccount(customer);
    const invite = (customer.invites ?? []).find((item) => item.id === inviteId);
    if (!invite) return { ok: false, code: "missing-invite" };
    customer.invites = (customer.invites ?? []).filter((item) => item.id !== inviteId);
    writeAudit(store, customer.id, person, `Revoked the invite to ${invite.email}`, { action: "invite-revoke", targetEmail: invite.email });
    return { ok: true };
  });
}

export async function readInviteConfirm(stage: DataStage, token: string) {
  const store = await readShell(stage);
  const found = findInvite(store, token);
  if (!found) return { status: "missing" as const };
  if (inviteExpired(found.invite)) return { status: "expired" as const, email: found.invite.email, company: found.customer.name };
  return {
    status: "open" as const,
    email: found.invite.email,
    name: found.invite.name,
    company: found.customer.name,
    invitedBy: found.invite.invitedBy ?? "",
  };
}

export async function confirmInviteRecord(stage: DataStage, person: Person, token: string, now = new Date()): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const found = findInvite(store, token);
    if (!found) return { ok: false, code: "missing-invite" };
    return acceptInviteOnStore(store, found, person, now);
  });
}

export async function setInviteExpiry(stage: DataStage, token: string, expiresAt: string) {
  return update(stage, (store) => {
    const found = findInvite(store, token);
    if (!found) return { ok: false, code: "missing-invite" };
    found.invite.expiresAt = expiresAt;
    return { ok: true };
  });
}

export async function inviteCustomerPersonRecord(
  stage: DataStage,
  person: Person,
  input: { name: string; email: string; role: string },
  origin = "",
): Promise<Ok | Fail> {
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 80);
  const email = cleanEmail(input.email);
  if (!name) return { ok: false, code: "need-person-name" };
  if (!email) return { ok: false, code: "need-email" };
  if (!usableEmail(email)) return { ok: false, code: "bad-email" };
  if (!isCustomerRole(input.role)) return { ok: false, code: "bad-role" };
  const role = input.role;
  const token = newInviteToken();
  const sentAt = new Date().toISOString();
  const expiresAt = inviteExpiry(new Date(sentAt));
  const invitedBy = person.name || person.email;
  const stored = await update(stage, (store) => {
    const customer = customerFor(store.customers ?? [], person);
    if (!customer || usesLegacyRoles(customer) || customerRole(customer, person) !== "admin") {
      return { ok: false, code: "admin-only" };
    }
    if (lockOn(store, person)) return { ok: false, code: "missing-project" };
    keepCustomerAccount(customer);
    const blocked = inviteBlocked(store, customer, email, "customer");
    if (blocked) return blocked;
    if (seatsFull(customer)) return { ok: false, code: "seats-used" };
    customer.invites = customer.invites ?? [];
    customer.invites.push({ id: crypto.randomUUID(), name, email, role, token: hashInviteToken(token), invitedBy, sentAt, expiresAt });
    writeAudit(store, customer.id, person, `Sent an invite to ${email}`, { action: "invite-send", targetEmail: email });
    return { ok: true, company: customer.name };
  });
  if (!stored.ok) return stored;
  const mail = await sendInviteMail({
    name,
    email,
    company: stored.company,
    invitedBy,
    link: confirmLink(origin, token),
  });
  return { ok: true, sent: mail.sent };
}

export async function resendCustomerPersonInviteRecord(
  stage: DataStage,
  person: Person,
  inviteId: string,
  origin = "",
): Promise<Ok | Fail> {
  const token = newInviteToken();
  const sentAt = new Date().toISOString();
  const expiresAt = inviteExpiry(new Date(sentAt));
  const invitedBy = person.name || person.email;
  const stored = await update(stage, (store) => {
    const customer = customerFor(store.customers ?? [], person);
    if (!customer || usesLegacyRoles(customer) || customerRole(customer, person) !== "admin") {
      return { ok: false, code: "admin-only" };
    }
    if (lockOn(store, person)) return { ok: false, code: "missing-project" };
    const invite = (customer.invites ?? []).find((item) => item.id === inviteId);
    if (!invite) return { ok: false, code: "missing-invite" };
    if (inviteExpired(invite) && seatsFull(customer)) return { ok: false, code: "seats-used" };
    const blocked = inviteBlocked(store, customer, invite.email, "customer");
    if (blocked && blocked.code !== "dup-invite") return blocked;
    invite.token = hashInviteToken(token);
    invite.invitedBy = invitedBy;
    invite.sentAt = sentAt;
    invite.expiresAt = expiresAt;
    invite.expiredLogged = false;
    writeAudit(store, customer.id, person, `Resent an invite to ${invite.email}`, { action: "invite-resend", targetEmail: invite.email });
    return { ok: true, company: customer.name, email: invite.email, name: invite.name };
  });
  if (!stored.ok) return stored;
  const mail = await sendInviteMail({
    name: stored.name,
    email: stored.email,
    company: stored.company,
    invitedBy,
    link: confirmLink(origin, token),
  });
  return { ok: true, sent: mail.sent };
}

export async function cancelCustomerPersonInviteRecord(stage: DataStage, person: Person, inviteId: string): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const customer = customerFor(store.customers ?? [], person);
    if (!customer || usesLegacyRoles(customer) || customerRole(customer, person) !== "admin") {
      return { ok: false, code: "admin-only" };
    }
    if (lockOn(store, person)) return { ok: false, code: "missing-project" };
    const invite = (customer.invites ?? []).find((item) => item.id === inviteId);
    if (!invite) return { ok: false, code: "missing-invite" };
    customer.invites = (customer.invites ?? []).filter((item) => item.id !== inviteId);
    writeAudit(store, customer.id, person, `Revoked the invite to ${invite.email}`, { action: "invite-revoke", targetEmail: invite.email });
    return { ok: true };
  });
}

export async function customerPeople(stage: DataStage, person: Person) {
  const store = await readShell(stage);
  const customer = customerFor(store.customers ?? [], person);
  if (!customer || lockOn(store, person) || usesLegacyRoles(customer) || customerRole(customer, person) !== "admin") return null;
  const projects = store.projects
    .filter((project) => project.customerId === customer.id)
    .map((project) => ({ id: project.id, name: project.name }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  keepCustomerAccount(customer);
  return {
    name: customer.name,
    projects,
    seatLimit: usesSeatLimit(customer),
    seatsUsed: seatsUsed(customer),
    seatsBought: seatsBought(customer),
    people: customer.people.map((item) => ({
      sub: item.sub,
      email: item.email,
      name: item.name,
      role: item.role === "standard" ? "standard" : "admin",
      projectIds: item.projectIds ?? [],
      status: personStatus(item),
      heldBy: item.heldBy === "vendor" ? "vendor" : item.heldBy === "customer" ? "customer" : "",
    })),
    invites: (customer.invites ?? []).map((invite) => ({
      id: invite.id,
      name: invite.name,
      email: invite.email,
      role: invite.role,
      status: inviteStatus(invite),
    })),
  };
}

export async function customerLog(stage: DataStage, person: Person) {
  const store = await readShell(stage);
  const customer = customerFor(store.customers ?? [], person);
  if (!customer || lockOn(store, person) || usesLegacyRoles(customer) || customerRole(customer, person) !== "admin") {
    if (customer && !lockOn(store, person)) await noteAccessDenied(stage, person, customer.id);
    return null;
  }
  return {
    name: customer.name,
    lines: logLines(await auditFor(stage, store, customer.id, false), customer.id, false),
  };
}

export async function doorStaffOnTeam(stage: DataStage, email: string) {
  const store = await readShell(stage);
  const key = emailKey(email);
  if (!key) return false;
  if (emailKey(store.founder?.email ?? "") === key) return true;
  return (store.operators ?? []).some((item) => emailKey(item.email) === key);
}

export async function doorCustomers(stage: DataStage) {
  const store = await readShell(stage);
  return (store.customers ?? [])
    .map((customer) => doorCustomerSummary(customer))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export async function doorCustomer(stage: DataStage, customerId: string) {
  const store = await readShell(stage);
  const customer = (store.customers ?? []).find((item) => item.id === customerId);
  if (!customer) return null;
  keepCustomerAccount(customer);
  const projects = store.projects
    .filter((project) => project.customerId === customer.id)
    .map((project) => ({ id: project.id, name: project.name }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const names = new Map(projects.map((project) => [project.id, project.name]));
  return {
    ...doorCustomerSummary(customer),
    projects,
    people: customer.people.map((item) => ({
      name: item.name,
      email: item.email,
      role: item.role === "standard" ? "standard" : "admin",
      status: personStatus(item),
      heldBy: item.heldBy === "vendor" ? "vendor" : item.heldBy === "customer" ? "customer" : "",
      projectIds: item.projectIds ?? [],
      projects: (item.projectIds ?? []).map((id) => names.get(id) ?? "").filter(Boolean),
    })),
    invites: (customer.invites ?? []).map((invite) => ({
      id: invite.id,
      name: invite.name,
      email: invite.email,
      role: invite.role === "standard" ? "standard" : "admin",
      status: inviteStatus(invite),
    })),
    log: logLines(await auditFor(stage, store, customer.id, false), customer.id, false).map((line) => ({
      who: line.who,
      what: doorLogWhat(line.action, line.what),
      when: line.when,
      at: line.at,
      action: line.action,
      targetEmail: line.targetEmail,
    })),
  };
}

export async function doorSearch(stage: DataStage, query: string) {
  const needle = query.replace(/\s+/g, " ").trim().toLowerCase();
  if (!needle) return [];
  const store = await readShell(stage);
  const hits: { customerId: string; customerName: string; personName: string; email: string; status: string; role: string }[] = [];
  for (const customer of store.customers ?? []) {
    keepCustomerAccount(customer);
    const customerStatus = subscriptionOf(customer).status;
    if (customer.name.toLowerCase().includes(needle) || customerStatus.toLowerCase().includes(needle)) {
      hits.push({ customerId: customer.id, customerName: customer.name, personName: "", email: "", status: customerStatus, role: "" });
    }
    for (const person of customer.people) {
      const role = person.role === "standard" ? "standard" : "admin";
      const status = personStatus(person);
      const hay = [person.name, person.email, status, role, role === "admin" ? "admin" : "standard user"].join(" ").toLowerCase();
      if (!hay.includes(needle)) continue;
      hits.push({
        customerId: customer.id,
        customerName: customer.name,
        personName: person.name,
        email: person.email,
        status,
        role,
      });
    }
    for (const invite of customer.invites ?? []) {
      const role = invite.role === "standard" ? "standard" : "admin";
      const status = inviteStatus(invite);
      const hay = [invite.name, invite.email, status, role, role === "admin" ? "admin" : "standard user"].join(" ").toLowerCase();
      if (!hay.includes(needle)) continue;
      hits.push({
        customerId: customer.id,
        customerName: customer.name,
        personName: invite.name,
        email: invite.email,
        status,
        role,
      });
    }
  }
  return hits;
}

export async function doorTeam(stage: DataStage, staff: Person) {
  if (!(await doorStaffOnTeam(stage, staff.email))) return null;
  const store = await readShell(stage);
  keepOperators(store);
  return {
    founder: samePerson(store.founder, staff) || emailKey(store.founder?.email ?? "") === emailKey(staff.email),
    operators: (store.operators ?? []).map((item) => ({ name: item.name, email: item.email })),
  };
}

export async function doorCreateCustomer(stage: DataStage, staff: Person, name: string) {
  return createCustomerAccount(stage, teamPerson(staff), name);
}

export async function doorSaveSubscription(
  stage: DataStage,
  staff: Person,
  customerId: string,
  input: { startDate: string; endDate: string; seats: string; status: string },
) {
  return saveSubscriptionRecord(stage, teamPerson(staff), customerId, input);
}

export async function doorInvite(stage: DataStage, staff: Person, customerId: string, input: { name: string; email: string; role: string }, origin: string) {
  const person = teamPerson(staff);
  const store = await readShell(stage);
  const customer = (store.customers ?? []).find((item) => item.id === customerId);
  if (!customer) return { ok: false as const, code: "missing-customer" };
  if (!customerHasAdmin(store.projects, customer)) {
    if (input.role === "standard") return { ok: false as const, code: "need-first-admin" };
    return inviteCustomerAdminRecord(stage, person, customerId, { name: input.name, email: input.email }, origin);
  }
  return doorInvitePerson(stage, person, customerId, input, origin);
}

export async function doorResendInvite(stage: DataStage, staff: Person, customerId: string, inviteId: string, origin: string) {
  return resendCustomerInviteRecord(stage, teamPerson(staff), customerId, inviteId, origin);
}

export async function doorRevokeInvite(stage: DataStage, staff: Person, customerId: string, inviteId: string) {
  return cancelCustomerInviteRecord(stage, teamPerson(staff), customerId, inviteId);
}

export async function doorChangeRole(stage: DataStage, staff: Person, customerId: string, email: string, role: string) {
  if (!isCustomerRole(role)) return { ok: false as const, code: "bad-role" };
  const person = teamPerson(staff);
  return update(stage, (store) => {
    if (!isOperator(store, person)) return { ok: false as const, code: "missing-page" };
    const customer = (store.customers ?? []).find((item) => item.id === customerId);
    if (!customer) return { ok: false as const, code: "missing-customer" };
    keepCustomerAccount(customer);
    const seat = customer.people.find((item) => emailKey(item.email) === emailKey(email));
    if (!seat || !personHasAccess(seat)) return { ok: false as const, code: "missing-person" };
    if (role === "standard" && lastAdminBlocked(customer, seat)) return { ok: false as const, code: "need-customer-admin" };
    const previous = seat.role === "standard" ? "standard" : "admin";
    seat.role = role;
    seat.admin = role === "admin";
    if (role === "admin") seat.projectIds = [];
    if (previous !== role) {
      writeAudit(store, customer.id, vendorActor(person), `Changed ${seat.email} to ${role === "standard" ? "Standard user" : "Admin"}`, {
        action: "role-change",
        targetEmail: seat.email,
      });
    }
    return { ok: true as const };
  });
}

export async function doorAssignProjects(stage: DataStage, staff: Person, customerId: string, email: string, projectIds: string[]) {
  const person = teamPerson(staff);
  return update(stage, (store) => {
    if (!isOperator(store, person)) return { ok: false as const, code: "missing-page" };
    const customer = (store.customers ?? []).find((item) => item.id === customerId);
    if (!customer) return { ok: false as const, code: "missing-customer" };
    keepCustomerAccount(customer);
    const seat = customer.people.find((item) => emailKey(item.email) === emailKey(email));
    if (!seat || !personHasAccess(seat) || seat.role !== "standard") return { ok: false as const, code: "missing-person" };
    const allowed = new Set(store.projects.filter((project) => project.customerId === customer.id).map((project) => project.id));
    const previous = new Set(seat.projectIds ?? []);
    const next = [...new Set(projectIds.filter((id) => allowed.has(id)))];
    seat.projectIds = next;
    const names = new Map(store.projects.filter((project) => project.customerId === customer.id).map((project) => [project.id, project.name]));
    for (const id of next) {
      if (!previous.has(id)) {
        writeAudit(store, customer.id, vendorActor(person), `Assigned ${names.get(id) ?? "a project"} to ${seat.email}`, {
          action: "project-assign",
          targetEmail: seat.email,
        });
      }
    }
    for (const id of previous) {
      if (!next.includes(id)) {
        writeAudit(store, customer.id, vendorActor(person), `Removed ${names.get(id) ?? "a project"} from ${seat.email}`, {
          action: "project-remove",
          targetEmail: seat.email,
        });
      }
    }
    return { ok: true as const };
  });
}

export async function doorChangeAccess(stage: DataStage, staff: Person, customerId: string, email: string, action: "suspend" | "restore" | "revoke") {
  if (!coopaiSignInOn()) return { ok: false as const, code: "missing-page" };
  const result = await update(stage, (store) => changePersonAccess(store, teamPerson(staff), email, action, "vendor", customerId));
  if (result.ok) await dropSessions(email);
  return result;
}

export async function doorAddTeammate(stage: DataStage, staff: Person, input: { name: string; email: string }) {
  return addOperatorRecord(stage, teamPerson(staff), input);
}

export async function doorRemoveTeammate(stage: DataStage, staff: Person, email: string) {
  const result = await removeOperatorRecord(stage, teamPerson(staff), email);
  if (result.ok) {
    const { closeStaffSessionsForEmail } = await import("./staff");
    await closeStaffSessionsForEmail(email);
  }
  return result;
}

function teamPerson(staff: Person): Person {
  return { sub: staff.sub, email: staff.email, name: staff.name };
}

async function doorInvitePerson(
  stage: DataStage,
  person: Person,
  customerId: string,
  input: { name: string; email: string; role: string },
  origin: string,
): Promise<Ok | Fail> {
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 80);
  const email = cleanEmail(input.email);
  if (!name) return { ok: false, code: "need-person-name" };
  if (!email) return { ok: false, code: "need-email" };
  if (!usableEmail(email)) return { ok: false, code: "bad-email" };
  if (!isCustomerRole(input.role)) return { ok: false, code: "bad-role" };
  const role = input.role;
  const token = newInviteToken();
  const sentAt = new Date().toISOString();
  const expiresAt = inviteExpiry(new Date(sentAt));
  const invitedBy = person.name || person.email;
  const stored = await update(stage, (store) => {
    if (!isOperator(store, person)) return { ok: false as const, code: "missing-page" };
    const customer = (store.customers ?? []).find((item) => item.id === customerId);
    if (!customer) return { ok: false as const, code: "missing-customer" };
    keepCustomerAccount(customer);
    const blocked = inviteBlocked(store, customer, email, "vendor");
    if (blocked) return blocked;
    if (seatsFull(customer)) return { ok: false as const, code: "seats-used" };
    customer.invites = customer.invites ?? [];
    customer.invites.push({ id: crypto.randomUUID(), name, email, role, token: hashInviteToken(token), invitedBy, sentAt, expiresAt });
    writeAudit(store, customer.id, vendorActor(person), `Sent an invite to ${email}`, { action: "invite-send", targetEmail: email });
    return { ok: true as const, company: customer.name };
  });
  if (!stored.ok) return stored;
  const mail = await sendInviteMail({
    name,
    email,
    company: stored.company,
    invitedBy,
    link: confirmLink(origin, token),
  });
  return { ok: true, sent: mail.sent };
}

function doorCustomerSummary(customer: Customer) {
  const subscription = subscriptionOf(customer);
  return {
    id: customer.id,
    name: customer.name,
    subscription: {
      startDate: subscription.startDate,
      endDate: subscription.endDate,
      seats: subscription.seats,
      status: subscription.status,
      seatsUsed: seatsUsed(customer),
      noLimit: !usesSeatLimit(customer),
    },
  };
}

export async function operatorCustomerLog(stage: DataStage, person: Person, customerId: string) {
  const access = await operatorAccess(stage, person);
  if (!access.operator) {
    await noteAccessDenied(stage, person);
    return null;
  }
  const store = await readShell(stage);
  const customer = (store.customers ?? []).find((item) => item.id === customerId);
  if (!customer) return null;
  return {
    name: customer.name,
    lines: logLines(await auditFor(stage, store, customer.id, true), customer.id, true),
  };
}

async function auditFor(stage: DataStage, store: StoreFile, customerId: string, includeOperator: boolean) {
  if (process.env.COOPAI_STORE) return store;
  const ids = includeOperator ? [customerId, ""] : [customerId];
  const rows = await sql<{ line: AuditLine }>(
    "select line from app_audit where stage = $1 and customer_id = any($2::text[]) and at > $3 order by seq",
    [stage, ids, auditCutoff()],
  );
  return { audit: rows.map((row) => row.line) };
}

function auditCutoff() {
  return addMonths(clockNow(), -LOG_KEEP_MONTHS).toISOString();
}

async function appendAudit(query: Query, stage: DataStage, lines: AuditLine[]) {
  if (lines.length === 0) return;
  await query(
    `with expired as (delete from app_audit where stage = $1 and at <= $3)
     insert into app_audit (stage, customer_id, at, line)
     select $1, coalesce(l->>'customerId', ''), l->>'at', l from jsonb_array_elements($2::jsonb) with ordinality as x(l, n) order by n`,
    [stage, JSON.stringify(lines), auditCutoff()],
  );
}

const sameActor = (line: AuditLine, person: Person) => (line.actorId ? line.actorId === person.sub : line.who === personWho(person));

/** Writes at most one line of a kind per person per day. An ordinary visit only reads. */
async function noteDaily(stage: DataStage, customerId: string, person: Person, what: string, action: string, matches: (line: AuditLine) => boolean) {
  const today = clockToday();
  const noted = async (query: Query) => {
    const rows = await query<{ line: AuditLine }>(
      "select line from app_audit where stage = $1 and customer_id = $2 and at >= $3 and at < $4 and (line->>'what' = $5 or line->>'action' = $6)",
      [stage, customerId, today, new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10), what, action],
    );
    return rows.some(({ line }) => matches(line) && sameActor(line, person) && line.at.slice(0, 10) === today);
  };
  if (await noted(sql)) return { ok: true };
  await transaction(async (query) => {
    await query("select pg_advisory_xact_lock(hashtext($1))", [`audit:${stage}:${customerId}`]);
    if (await noted(query)) return;
    await appendAudit(query, stage, [writeAudit({ audit: [] }, customerId, person, what, { action, targetEmail: person.email })]);
  });
  return { ok: true };
}

export async function noteSignIn(stage: DataStage, person: Person) {
  if (!process.env.COOPAI_STORE) {
    const store = await readShell(stage);
    const customer = customerFor(store.customers ?? [], person);
    if (!customer && !isOperator(store, person)) return { ok: true };
    return noteDaily(stage, customer?.id ?? "", person, "Signed in", "sign-in", (line) => line.what === "Signed in");
  }
  return update(stage, (store) => {
    const customer = customerFor(store.customers ?? [], person);
    const customerId = customer?.id ?? (isOperator(store, person) ? "" : "");
    if (!customer && !isOperator(store, person)) return { ok: true };
    const who = personWho(person);
    const today = clockToday();
    const already = (store.audit ?? []).some(
      (line) =>
        line.customerId === customerId &&
        (line.actorId ? line.actorId === person.sub : line.who === who) &&
        line.what === "Signed in" &&
        line.at.slice(0, 10) === today,
    );
    if (!already) writeAudit(store, customerId, person, "Signed in", { action: "sign-in", targetEmail: person.email });
    return { ok: true };
  });
}

export async function noteAccessDenied(stage: DataStage, person: Person, customerId = "") {
  if (!process.env.COOPAI_STORE) {
    const store = await readShell(stage);
    const customer = customerId
      ? (store.customers ?? []).find((item) => item.id === customerId)
      : customerFor(store.customers ?? [], person);
    return noteDaily(stage, customer?.id ?? "", person, "Access denied", "access-denied", (line) => line.action === "access-denied");
  }
  return update(stage, (store) => {
    const customer = customerId
      ? (store.customers ?? []).find((item) => item.id === customerId)
      : customerFor(store.customers ?? [], person);
    const id = customer?.id ?? "";
    const today = clockToday();
    const already = (store.audit ?? []).some(
      (line) =>
        line.customerId === id &&
        line.action === "access-denied" &&
        (line.actorId ? line.actorId === person.sub : line.who === personWho(person)) &&
        line.at.slice(0, 10) === today,
    );
    if (!already) writeAudit(store, id, person, "Access denied", { action: "access-denied", targetEmail: person.email });
    return { ok: true };
  });
}

export async function setCustomerRoleRecord(stage: DataStage, person: Person, email: string, role: string): Promise<Ok | Fail> {
  if (!isCustomerRole(role)) return { ok: false, code: "bad-role" };
  return update(stage, (store) => {
    const customer = customerFor(store.customers ?? [], person);
    if (!customer || usesLegacyRoles(customer) || customerRole(customer, person) !== "admin") {
      return { ok: false, code: "admin-only" };
    }
    if (lockOn(store, person)) return { ok: false, code: "missing-project" };
    const seat = customer.people.find((item) => emailKey(item.email) === emailKey(email));
    if (!seat || !personHasAccess(seat)) return { ok: false, code: "missing-person" };
    if (role === "standard" && lastAdminBlocked(customer, seat)) return { ok: false, code: "need-customer-admin" };
    const previous = seat.role === "standard" ? "standard" : "admin";
    const held = [...(seat.projectIds ?? [])];
    seat.role = role;
    seat.admin = role === "admin";
    if (role === "admin") seat.projectIds = [];
    if (previous !== role) {
      writeAudit(
        store,
        customer.id,
        person,
        `Changed ${seat.name || seat.email} to ${role === "standard" ? "Standard user" : "Admin"}`,
        { action: "role-change", targetEmail: seat.email },
      );
    }
    if (role === "admin") {
      const names = new Map(store.projects.filter((project) => project.customerId === customer.id).map((project) => [project.id, project.name]));
      for (const id of held) {
        writeAudit(store, customer.id, person, `Removed ${names.get(id) ?? "a project"} from ${seat.name || seat.email}`, {
          action: "project-remove",
          targetEmail: seat.email,
        });
      }
    }
    return { ok: true };
  });
}

export async function assignProjectsRecord(stage: DataStage, person: Person, email: string, projectIds: string[]): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const customer = customerFor(store.customers ?? [], person);
    if (!customer || usesLegacyRoles(customer) || customerRole(customer, person) !== "admin") {
      return { ok: false, code: "admin-only" };
    }
    if (lockOn(store, person)) return { ok: false, code: "missing-project" };
    const seat = customer.people.find((item) => emailKey(item.email) === emailKey(email));
    if (!seat || !personHasAccess(seat) || seat.role !== "standard") return { ok: false, code: "missing-person" };
    const allowed = new Set(store.projects.filter((project) => project.customerId === customer.id).map((project) => project.id));
    const previous = new Set(seat.projectIds ?? []);
    const next = [...new Set(projectIds.filter((id) => allowed.has(id)))];
    seat.projectIds = next;
    const names = new Map(store.projects.filter((project) => project.customerId === customer.id).map((project) => [project.id, project.name]));
    for (const id of next) {
      if (!previous.has(id)) {
        writeAudit(store, customer.id, person, `Assigned ${names.get(id) ?? "a project"} to ${seat.name || seat.email}`, {
          action: "project-assign",
          targetEmail: seat.email,
        });
      }
    }
    for (const id of previous) {
      if (!next.includes(id)) {
        writeAudit(store, customer.id, person, `Removed ${names.get(id) ?? "a project"} from ${seat.name || seat.email}`, {
          action: "project-remove",
          targetEmail: seat.email,
        });
      }
    }
    return { ok: true };
  });
}

export async function removeCustomerPersonRecord(stage: DataStage, person: Person, email: string): Promise<Ok | Fail> {
  if (coopaiSignInOn()) return revokeCustomerPersonRecord(stage, person, email);
  return update(stage, (store) => {
    const customer = customerFor(store.customers ?? [], person);
    if (!customer || usesLegacyRoles(customer) || customerRole(customer, person) !== "admin") {
      return { ok: false, code: "admin-only" };
    }
    if (lockOn(store, person)) return { ok: false, code: "missing-project" };
    const seat = customer.people.find((item) => emailKey(item.email) === emailKey(email));
    if (!seat) return { ok: false, code: "missing-person" };
    if (lastAdminBlocked(customer, seat)) return { ok: false, code: "need-customer-admin" };
    customer.people = customer.people.filter((item) => item !== seat);
    for (const project of store.projects) {
      if (project.customerId !== customer.id) continue;
      project.members = project.members.filter((member) => emailKey(member.email) !== emailKey(email) && (!seat.sub || member.sub !== seat.sub));
    }
    writeAudit(store, customer.id, person, `Removed ${seat.name || seat.email}`, { action: "person-remove", targetEmail: seat.email });
    return { ok: true };
  });
}

export async function suspendCustomerPersonRecord(stage: DataStage, person: Person, email: string): Promise<Ok | Fail> {
  if (!coopaiSignInOn()) return { ok: false, code: "missing-page" };
  const result = await update(stage, (store) => changePersonAccess(store, person, email, "suspend", "customer"));
  if (result.ok) await dropSessions(email);
  return result;
}

export async function restoreCustomerPersonRecord(stage: DataStage, person: Person, email: string): Promise<Ok | Fail> {
  if (!coopaiSignInOn()) return { ok: false, code: "missing-page" };
  const result = await update(stage, (store) => changePersonAccess(store, person, email, "restore", "customer"));
  if (result.ok) await dropSessions(email);
  return result;
}

export async function revokeCustomerPersonRecord(stage: DataStage, person: Person, email: string): Promise<Ok | Fail> {
  if (!coopaiSignInOn()) return { ok: false, code: "missing-page" };
  const result = await update(stage, (store) => changePersonAccess(store, person, email, "revoke", "customer"));
  if (result.ok) await dropSessions(email);
  return result;
}

export async function roleForProject(stage: DataStage, person: Person, projectId: string) {
  const store = await readShell(stage);
  if (lockOn(store, person)) return null;
  const project = store.projects.find((item) => item.id === projectId);
  if (!project) return null;
  return seatRole(store, project, person);
}

export async function inviteTokenFor(stage: DataStage, customerId: string, email: string) {
  const { sentInviteMail } = await import("./mail");
  const mailed = [...sentInviteMail()].reverse().find((item) => emailKey(item.to) === emailKey(email));
  const link = mailed?.text.split("\n").find((line) => line.includes("/invite/")) ?? "";
  const fromMail = inviteTokenFromLink(link.trim());
  if (fromMail) return fromMail;
  const store = await readShell(stage);
  const customer = (store.customers ?? []).find((item) => item.id === customerId);
  const invite = (customer?.invites ?? []).find((item) => emailKey(item.email) === emailKey(email));
  if (!invite?.token || invite.token.startsWith("h:")) return "";
  return invite.token;
}

export async function pendingInvitePath(stage: DataStage, email: string) {
  const store = await readShell(stage);
  const key = emailKey(email);
  if (!key) return "";
  for (const customer of store.customers ?? []) {
    const invite = (customer.invites ?? []).find((item) => emailKey(item.email) === key && !inviteExpired(item));
    if (invite) return "/invite/pending";
  }
  return "";
}

export async function readPendingInvite(stage: DataStage, email: string) {
  const store = await readShell(stage);
  const key = emailKey(email);
  if (!key) return { status: "missing" as const };
  for (const customer of store.customers ?? []) {
    const invite = (customer.invites ?? []).find((item) => emailKey(item.email) === key);
    if (!invite) continue;
    if (inviteExpired(invite)) return { status: "expired" as const, email: invite.email, company: customer.name };
    return {
      status: "open" as const,
      email: invite.email,
      name: invite.name,
      company: customer.name,
      invitedBy: invite.invitedBy ?? "",
    };
  }
  return { status: "missing" as const };
}

export async function confirmPendingInviteRecord(stage: DataStage, person: Person, now = new Date()): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const key = emailKey(person.email);
    let found: { customer: Customer; invite: NonNullable<Customer["invites"]>[number] } | null = null;
    for (const customer of store.customers ?? []) {
      const invite = (customer.invites ?? []).find((item) => emailKey(item.email) === key);
      if (invite) {
        found = { customer, invite };
        break;
      }
    }
    if (!found) return { ok: false, code: "missing-invite" };
    return acceptInviteOnStore(store, found, person, now);
  });
}

export async function emailIsBrandNew(stage: DataStage, email: string) {
  const key = emailKey(email);
  if (!key) return false;
  const store = await readShell(stage);
  if (emailKey(store.founder?.email ?? "") === key) return false;
  if ((store.operators ?? []).some((item) => emailKey(item.email) === key)) return false;
  if (emailHasCustomerSeat(store.customers ?? [], key)) return false;
  if ((store.accounts ?? []).some((item) => emailKey(item.email) === key && item.id)) {
    const account = (store.accounts ?? []).find((item) => emailKey(item.email) === key);
    if (account?.id && (store.customers ?? []).some((customer) => customer.people.some((seat) => seat.sub === account.id))) return false;
  }
  try {
    const rows = await sql<{ id: string }>(`select id from "user" where lower(email) = lower($1) limit 1`, [key]);
    if (rows.length > 0) return false;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!/does not exist|undefined_table/i.test(message)) return false;
  }
  return true;
}

export async function listOperators(stage: DataStage, person: Person) {
  const access = await operatorAccess(stage, person);
  if (!access.operator) return null;
  const store = await readShell(stage);
  keepOperators(store);
  return {
    founder: access.founder,
    operators: structuredClone(store.operators ?? []),
  };
}

export async function addOperatorRecord(
  stage: DataStage,
  person: Person,
  input: { name: string; email: string },
): Promise<Ok | Fail> {
  const access = await operatorAccess(stage, person);
  if (!access.founder) return { ok: false, code: "founder-only" };
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 80);
  const email = cleanEmail(input.email);
  if (!name) return { ok: false, code: "need-person-name" };
  if (!email) return { ok: false, code: "need-email" };
  if (!usableEmail(email)) return { ok: false, code: "bad-email" };
  return update(stage, (store) => {
    keepOperators(store);
    if (!samePerson(store.founder, person)) return { ok: false, code: "founder-only" };
    if (findOperator(store.operators ?? [], { sub: "", email, name })) return { ok: false, code: "dup-operator" };
    store.operators = store.operators ?? [];
    store.operators.push({ sub: "", email, name });
    writeAudit(store, "", person, `Added operator ${name}`, { action: "operator-add", targetEmail: email });
    return { ok: true };
  });
}

export async function removeOperatorRecord(stage: DataStage, person: Person, email: string): Promise<Ok | Fail> {
  const access = await operatorAccess(stage, person);
  if (!access.founder) return { ok: false, code: "founder-only" };
  return update(stage, (store) => {
    keepOperators(store);
    if (!samePerson(store.founder, person)) return { ok: false, code: "founder-only" };
    const target = findOperator(store.operators ?? [], { sub: "", email, name: "" });
    if (!target) return { ok: false, code: "missing-operator" };
    if (samePerson(store.founder, { sub: target.sub, email: target.email, name: target.name })) {
      return { ok: false, code: "keep-founder" };
    }
    store.operators = (store.operators ?? []).filter((item) => item !== target);
    writeAudit(store, "", person, `Removed operator ${target.name || target.email}`, {
      action: "operator-remove",
      targetEmail: target.email,
    });
    return { ok: true };
  });
}

export async function placeOnCustomer(stage: DataStage, customerId: string, person: Person): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const customer = (store.customers ?? []).find((item) => item.id === customerId);
    if (!customer) return { ok: false, code: "missing-customer" };
    const held = customerHoldingEmail(store.customers ?? [], person.email) ?? customerHolding(store.customers ?? [], person);
    if (held && held.id !== customer.id) {
      return { ok: false, code: "dup-customer" };
    }
    placePerson(store.customers ?? [], customer, person);
    return { ok: true };
  });
}

export async function bindCustomerSeat(stage: DataStage, person: Person): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const customer = customerHoldingEmail(store.customers ?? [], person.email);
    if (!customer) return { ok: false, code: "missing-customer" };
    placePerson(store.customers ?? [], customer, person);
    return { ok: true };
  });
}

export async function portfolioQuestions(stage: DataStage, person: Person) {
  const store = await readShell(stage);
  const customer = customerFor(store.customers ?? [], person);
  if (!customer || lockOn(store, person)) return [];
  return portfolioBag(store, customer.id).questions;
}

export async function rememberQuestion(stage: DataStage, person: Person, projectId: string, text: string): Promise<Ok | Fail> {
  const question = text.replace(/\s+/g, " ").trim().slice(0, 2000);
  if (!question) return { ok: false, code: "missing-import" };
  return update(stage, (store) => {
    const customer = customerFor(store.customers ?? [], person);
    if (!customer || lockOn(store, person)) return { ok: false, code: "missing-project" };
    if (!projectId) {
      const bag = portfolioBag(store, customer.id);
      bag.questions = remember(bag.questions, question);
      return { ok: true };
    }
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    project.questions = remember(project.questions ?? [], question);
    return { ok: true };
  });
}

function remember(current: string[], question: string) {
  const line = question.replace(/\s+/g, " ").trim();
  return [line, ...current.filter((item) => item !== line)].slice(0, 8);
}

type ChatRow = { id: string; project_id: string; owner: string; customer_id: string; turns: StoredTurn[] };

const chatFrom = (row: ChatRow): StoredChat => ({
  id: row.id,
  projectId: row.project_id,
  owner: row.owner,
  ...(row.customer_id ? { customerId: row.customer_id } : {}),
  turns: Array.isArray(row.turns) ? row.turns : [],
});

export async function readChat(stage: DataStage, person: Person, chatId: string) {
  const store = await readShell(stage);
  let chat: StoredChat | undefined;
  if (process.env.COOPAI_STORE) {
    chat = store.chats?.find((item) => item.id === chatId && item.owner === person.sub);
  } else {
    if (!chatId || !customerFor(store.customers ?? [], person) || lockOn(store, person)) return null;
    const rows = await sql<ChatRow>(
      "select id, project_id, owner, customer_id, turns from app_chats where stage = $1 and owner = $2 and id = $3 limit 1",
      [stage, person.sub, chatId],
    );
    chat = rows[0] && chatFrom(rows[0]);
  }
  if (!chat || !chatOpen(store, person, chat)) return null;
  return chat;
}

export async function listChats(stage: DataStage, person: Person, projectId: string): Promise<RailChat[]> {
  const store = await readShell(stage);
  if (!process.env.COOPAI_STORE) {
    if (!chatOpen(store, person, { projectId })) return [];
    const rows = await sql<{ id: string; title: string; customer_id: string }>(
      `select id, title, customer_id from app_chats
        where stage = $1 and owner = $2 and project_id = $3 and jsonb_array_length(turns) > 0
        order by touched desc`,
      [stage, person.sub, projectId],
    );
    return rows.filter((row) => chatOpen(store, person, { projectId, customerId: row.customer_id })).map(({ id, title }) => ({ id, title }));
  }
  return (store.chats ?? [])
    .filter((chat) => chat.owner === person.sub && chat.projectId === projectId && chat.turns.length > 0 && chatOpen(store, person, chat))
    .map((chat) => ({ id: chat.id, title: chatTitle(chat) }));
}

function chatTitle(chat: Pick<StoredChat, "turns">) {
  return chat.turns.map((turn) => turn.question.replace(/\s+/g, " ").trim()).find(Boolean) ?? "";
}

export async function writeTurn(
  stage: DataStage,
  person: Person,
  input: { chatId: string; projectId: string; question: string; answer: Answer; image?: string; prior: StoredTurn[] },
): Promise<string> {
  const turn = { question: input.question, answer: input.answer, image: input.image };
  const opening = () => [...input.prior, turn].filter((item) => item.question || item.image).slice(-40);
  if (!process.env.COOPAI_STORE) {
    await readShell(stage);
    return transaction(async (query) => {
      // A shared lock keeps access from changing while the turn is saved.
      const stored = await query<{ document: unknown }>("select document from app_store where stage = $1 for share", [stage]);
      const store = normalize(stored[0]?.document);
      settleStore(store);
      const customer = customerFor(store.customers ?? [], person);
      if (!customer || lockOn(store, person)) return "";
      if (input.projectId && !heldProject(store, input.projectId, person)) return "";
      const key = [stage, person.sub, input.projectId];
      const found = input.chatId
        ? await query<ChatRow>(
            "select id, project_id, owner, customer_id, turns from app_chats where stage = $1 and owner = $2 and project_id = $3 and id = $4 for update",
            [...key, input.chatId],
          )
        : [];
      if (found[0]) {
        const turns = [...chatFrom(found[0]).turns, turn].slice(-40);
        await query(
          `update app_chats set turns = $5::jsonb, title = $6, customer_id = $7, touched = nextval('app_chats_order')
            where stage = $1 and owner = $2 and project_id = $3 and id = $4`,
          [...key, input.chatId, JSON.stringify(turns), chatTitle({ turns }), customer.id],
        );
        return input.chatId;
      }
      const id = crypto.randomUUID();
      const turns = opening();
      await query(
        "insert into app_chats (stage, owner, project_id, id, customer_id, title, turns) values ($1, $2, $3, $4, $5, $6, $7::jsonb)",
        [...key, id, customer.id, chatTitle({ turns }), JSON.stringify(turns)],
      );
      return id;
    });
  }
  let id = "";
  await update(stage, (store) => {
    const customer = customerFor(store.customers ?? [], person);
    if (!customer || lockOn(store, person)) return { ok: true };
    if (input.projectId && !heldProject(store, input.projectId, person)) return { ok: true };
    if (!store.chats) store.chats = [];
    const owned = store.chats.find((chat) => chat.id === input.chatId && chat.owner === person.sub && chat.projectId === input.projectId);
    if (owned) {
      owned.turns = [...owned.turns, turn].slice(-40);
      owned.customerId = customer.id;
      store.chats = [owned, ...store.chats.filter((chat) => chat !== owned)];
      id = owned.id;
      return { ok: true };
    }
    id = crypto.randomUUID();
    store.chats = [{ id, projectId: input.projectId, owner: person.sub, customerId: customer.id, turns: opening() }, ...store.chats];
    return { ok: true };
  });
  return id;
}

export async function projectFor(stage: DataStage, id: string, person: Person, choice?: RowChoice) {
  const project = await projectFrom(stage, id, person);
  return project ? (await withRows(stage, [project], choice))[0]! : null;
}

/** Adds older versions to projects already opened, after checking access again. */
export async function loadHistory(stage: DataStage, person: Person, projects: Project[]) {
  forgetInRequest(`store:${stage}`);
  const store = await readShell(stage);
  const allowed = projects.flatMap((project) => {
    const fresh = heldProject(store, project.id, person);
    return fresh ? [fresh] : [];
  });
  if (allowed.length !== projects.length) return false;
  const full = await withRows(stage, allowed);
  const loaded = new Map(full.flatMap((project) => project.datasets.flatMap((dataset) => (dataset.versions ?? []).map((v) => [v.id, v.records] as const))));
  for (const project of projects) {
    for (const dataset of project.datasets) {
      for (const version of dataset.versions ?? []) version.records = loaded.get(version.id) ?? version.records;
    }
  }
  return true;
}

export async function projectShell(stage: DataStage, id: string, person: Person) {
  return projectFrom(stage, id, person);
}

/** Only called with projects that already passed the permission check. */
async function withRows(stage: DataStage, projects: Project[], choice: RowChoice = () => true): Promise<Project[]> {
  const copies = projects.map((project) => ({
    ...project,
    datasets: project.datasets.map((dataset) => ({ ...dataset, versions: (dataset.versions ?? []).map((version) => ({ ...version })) })),
  }));
  const wanted = copies.flatMap((project) =>
    project.datasets.flatMap((dataset) => dataset.versions.filter((version) => choice(dataset, version)).map((version) => ({ dataset, version }))),
  );
  if (wanted.length === 0) return copies;
  if (process.env.COOPAI_STORE) {
    const bag = readRecordsFile();
    for (const { dataset, version } of wanted) {
      if (bag[version.id]) version.records = bag[version.id] ?? [];
      version.records = (version.records ?? []).map((record) => ({ ...record }));
      for (const record of version.records) fillStoredDates(record, dataset.dateOrder);
    }
    for (const project of copies) applyNameMatches(project);
    return copies;
  }
  const stamp = ({ dataset, version }: (typeof wanted)[number]) => `${version.revision ?? ""}|${version.acceptedAt}|${dataset.dateOrder}`;
  const missing = wanted.filter((item) => {
    const hit = recordCache.get(stage, item.version.id, stamp(item));
    if (hit) item.version.records = hit.map((record) => ({ ...record }));
    return !hit;
  });
  if (missing.length) {
    const bag = await readRecordRows(sql, stage, missing.map((item) => item.version.id));
    for (const item of missing) {
      const records = bag[item.version.id];
      if (!records) continue;
      for (const record of records) fillStoredDates(record, item.dataset.dateOrder);
      recordCache.set(stage, item.version.id, stamp(item), records);
      item.version.records = records.map((record) => ({ ...record }));
    }
  }
  for (const project of copies) applyNameMatches(project);
  return copies;
}

/**
 * Records a person's decision that two spellings are one company or trade, or that they are different.
 * Records already imported are counted under the kept name from then on.
 */
export async function decideNameMatch(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { kind: NameKind; raw: string; to: string; keep: boolean },
): Promise<Ok | Fail> {
  const raw = input.raw.replace(/\s+/g, " ").trim();
  const to = input.to.replace(/\s+/g, " ").trim();
  if (!raw || !to || nameKey(raw) === nameKey(to)) return { ok: false, code: "missing-import" };
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const kind = input.kind;
    const list = kind === "company" ? "companies" : "trades";
    const names = project[list];
    const onList = (name: string) => names.find((item) => nameKey(item) === nameKey(name)) ?? "";
    project.nameMatches = project.nameMatches ?? [];
    project.keptApart = project.keptApart ?? [];
    const kept = canonicalName(project, kind, onList(to) || to);
    if (!input.keep) {
      if (!project.keptApart.some((pair) => pair.kind === kind && [nameKey(pair.a), nameKey(pair.b)].sort().join() === [nameKey(raw), nameKey(kept)].sort().join())) {
        project.keptApart.push({ kind, a: raw, b: kept });
      }
    } else {
      if (!onList(kept)) {
        // Two new spellings in one file: the kept one joins the project.
        if (kept.length > 80 || names.length >= 200) return { ok: false, code: "short-name" };
        names.push(kept);
      }
      const from = onList(raw);
      project.nameMatches = project.nameMatches.filter((match) => !(match.kind === kind && nameKey(match.from) === nameKey(raw)));
      project.nameMatches.push({ kind, from: from || raw, to: kept });
      if (from && nameKey(from) !== nameKey(kept)) {
        // A name already on the project folds into the kept one, and matches that pointed at it follow.
        for (const match of project.nameMatches) if (match.kind === kind && nameKey(match.to) === nameKey(from)) match.to = kept;
        project[list] = names.filter((item) => item !== from);
      }
      project.keptApart = project.keptApart.filter((pair) => !(pair.kind === kind && [nameKey(pair.a), nameKey(pair.b)].includes(nameKey(raw))));
      const field = kind === "company" ? "company" : "trade";
      const spellings = new Set([nameKey(raw), ...(from ? [nameKey(from)] : [])]);
      for (const dataset of project.datasets) {
        for (const choice of dataset[list]) {
          if (spellings.has(nameKey(choice.raw)) || (choice.to && spellings.has(nameKey(choice.to)))) choice.to = kept;
        }
        for (const version of dataset.versions ?? []) {
          for (const record of version.records ?? []) {
            if (record[field] && spellings.has(nameKey(record[field]!))) record[field] = kept;
          }
        }
      }
      if (project.draft) {
        for (const choice of project.draft[list]) if (spellings.has(nameKey(choice.raw))) choice.to = kept;
        if (!project.draft[list].some((choice) => nameKey(choice.raw) === nameKey(raw))) project.draft[list].push({ raw, to: kept });
      }
    }
    const customer = customerFor(store.customers ?? [], person);
    if (customer) writeAudit(store, customer.id, person, input.keep ? `Matched ${raw} to ${kept}` : `Kept ${raw} and ${kept} separate`, { action: "mapping-change" });
    return { ok: true };
  }, projectId);
}

/** Removes a confirmed match. Records go back to the spelling in their files on the next read. */
export async function undoNameMatch(stage: DataStage, person: Person, projectId: string, kind: NameKind, from: string): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const match = (project.nameMatches ?? []).find((item) => item.kind === kind && nameKey(item.from) === nameKey(from));
    if (!match) return { ok: false, code: "missing-import" };
    project.nameMatches = (project.nameMatches ?? []).filter((item) => item !== match);
    const list = kind === "company" ? "companies" : "trades";
    // A folded project name comes back. Every read counts records again from the spellings in their files.
    if (!project[list].some((item) => nameKey(item) === nameKey(match.from)) && project[list].some((item) => nameKey(item) === nameKey(match.to))) {
      project[list].push(match.from);
    }
    for (const dataset of project.datasets) {
      dataset[list] = dataset[list].filter((choice) => nameKey(choice.raw) !== nameKey(match.from));
    }
    const customer = customerFor(store.customers ?? [], person);
    if (customer) writeAudit(store, customer.id, person, `Undid the match of ${match.from} to ${match.to}`, { action: "mapping-change" });
    return { ok: true };
  }, projectId);
}

export async function savePlaceRecommend(
  stage: DataStage,
  person: Person,
  projectId: string,
  recommend: { asked: true; failed: boolean; places: RecommendedPlace[] },
): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project?.draft) return { ok: false, code: "missing-import" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    if (project.draft.placeRecommend) return { ok: true };
    project.draft.placeRecommend = recommend;
    return { ok: true };
  });
}

export async function confirmPlaceTree(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { places: RecommendedPlace[]; removeIds: string[]; confirmUsed: boolean },
): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project?.draft) return { ok: false, code: "missing-import" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    if (project.draft.preset !== "p6-schedule") return { ok: false, code: "missing-import" };
    if (!needsConfirmPlaces(project) && project.treeFromSchedule && project.draft.treeConfirmed) return { ok: true };
    const result = applyConfirmedTree(project, input.places, input.removeIds, input.confirmUsed);
    if (!result.ok) return { ok: false, code: result.code, name: result.name };
    matchSchedulePlaces(project);
    const customer = customerFor(store.customers ?? [], person);
    if (customer) writeAudit(store, customer.id, person, `Confirmed the places on ${project.name}`, { action: "mapping-change" });
    return { ok: true };
  });
}

export async function saveFloorHall(
  stage: DataStage,
  person: Person,
  projectId: string,
  floor: string,
  hallId: string,
): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    if (!project.treeFromSchedule) return { ok: false, code: "missing-import" };
    const hall = project.locations.find((place) => place.id === hallId && place.rank === "Hall");
    if (!hall) return { ok: false, code: "need-place-choice" };
    const floorName = floor.replace(/\s+/g, " ").trim();
    if (!floorName) return { ok: false, code: "need-place-name" };
    project.floorHalls = (project.floorHalls ?? []).filter((choice) => choice.floor.toLowerCase() !== floorName.toLowerCase());
    project.floorHalls.push({ floor: floorName, hallId: hall.id });
    if (project.draft) matchSchedulePlaces(project);
    const customer = customerFor(store.customers ?? [], person);
    if (customer) writeAudit(store, customer.id, person, `Matched ${floorName} to ${hall.name}`, { action: "mapping-change" });
    return { ok: true };
  });
}

function matchSchedulePlaces(project: Project) {
  const draft = project.draft;
  if (!draft) return;
  if (draft.preset === "doxel-progress") {
    matchAddedValues(project);
    return;
  }
  const index = draft.columns.findIndex((column) => column.use === "location");
  if (index < 0) return;
  const seen = new Set<string>();
  for (const row of draft.rows) {
    const raw = (row[index] ?? "").trim();
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    const placeId = fillPlace(raw, project.locations).placeId;
    if (!placeId) continue;
    const at = draft.places.findIndex((choice) => choice.raw === raw);
    if (at < 0) draft.places.push({ raw, to: placeId });
    else if (!draft.places[at]?.to) draft.places[at] = { raw, to: placeId };
  }
}

/** Saves what the model suggested for this import, keeping only pairs that name real values. */
export async function saveModelNames(stage: DataStage, person: Person, projectId: string, pairs: { kind: NameKind; raw: string; to: string }[]): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project?.draft) return { ok: false, code: "missing-import" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    project.draft.modelNames = pairs;
    return { ok: true };
  });
}

async function projectFrom(stage: DataStage, id: string, person: Person) {
  const store = await readShell(stage);
  const project = heldProject(store, id, person);
  if (!project) return null;
  const member = findMember(project.members, person);
  if (member && !member.sub && person.sub) {
    await update(stage, (draft) => {
      const row = heldProject(draft, id, person);
      const match = row && findMember(row.members, person);
      if (match && !match.sub) match.sub = person.sub;
      const customer = customerFor(draft.customers ?? [], person);
      if (customer) placePerson(draft.customers ?? [], customer, person);
      return { ok: true as const };
    });
    return heldProject(await readShell(stage), id, person);
  }
  return project;
}

export async function createProjectRecord(
  stage: DataStage,
  input: { name: string; structureId: string; copyFromId: string; person: Person },
): Promise<Created | Fail> {
  const named = cleanProjectName(input.name);
  if (!named.ok) return named;
  const structure = structureById(input.structureId);
  if (!structure) return { ok: false, code: "need-structure" };

  try {
    return await update(stage, (store) => {
      const customer = customerFor(store.customers ?? [], input.person);
      if (!customer || lockOn(store, input.person) || !canCreateOn(customer, input.person)) return { ok: false, code: "not-created" };
      let trades: string[] = [];
      let companies: string[] = [];
      if (input.copyFromId) {
        const source = heldProject(store, input.copyFromId, input.person);
        if (!source) return { ok: false, code: "missing-project" };
        trades = stringList(source.trades);
        companies = stringList(source.companies);
      }
      const id = crypto.randomUUID();
      const name = displayName(input.person);
      store.projects.push({
        id,
        customerId: customer.id,
        name: cleanName(input.name),
        owner: name.slice(0, 80),
        timeZone: DEFAULT_TIME_ZONE,
        structureId: structure.id,
        ranks: [...structure.ranks],
        locations: [],
        datasets: [],
        draft: null,
        members: [
          {
            id: crypto.randomUUID(),
            sub: input.person.sub,
            email: input.person.email,
            name,
            role: "admin",
          },
        ],
        trades,
        companies,
        questions: [],
        dashboards: [],
      });
      return { ok: true, id };
    });
  } catch {
    return { ok: false, code: "not-created" };
  }
}

export async function updateProjectRecord(
  stage: DataStage,
  person: Person,
  id: string,
  input: { name: string; owner: string; timeZone: string },
): Promise<Ok | Fail> {
  const named = cleanProjectName(input.name);
  if (!named.ok) return named;
  if (!isTimeZone(input.timeZone)) return { ok: false, code: "bad-zone" };
  return update(stage, (store) => {
    const project = heldProject(store, id, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    project.name = cleanName(input.name);
    project.owner = cleanName(input.owner).slice(0, 80);
    project.timeZone = input.timeZone;
    return { ok: true };
  });
}

export async function deleteProjectRecord(stage: DataStage, person: Person, id: string, confirm: string): Promise<Ok | Fail> {
  if (confirm !== "yes") return { ok: false, code: "confirm" };
  return update(stage, (store) => {
    const project = heldProject(store, id, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const before = store.projects.length;
    store.projects = store.projects.filter((item) => item.id !== id);
    if (store.projects.length === before) return { ok: false, code: "missing-project" };
    return { ok: true };
  });
}

export async function addPlaceRecord(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { name: string; rank: string; parentId: string },
): Promise<Added | Fail> {
  const pieces = listPieces(input.name);
  if (pieces.length === 0) return { ok: false, code: "need-place-name" };
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    let added = 0;
    let skipped = 0;
    let sawDup = false;
    let sawLong = false;
    let sawFull = false;
    for (const name of pieces) {
      if (name.length > 80) {
        skipped += 1;
        sawLong = true;
        continue;
      }
      const result = addPlace(project, {
        id: crypto.randomUUID(),
        name,
        rank: input.rank as Rank,
        parentId: input.parentId || null,
      });
      if (result.ok) {
        added += 1;
        continue;
      }
      if (result.code === "dup-place") {
        skipped += 1;
        sawDup = true;
        continue;
      }
      if (result.code === "short-name") {
        skipped += 1;
        sawLong = true;
        continue;
      }
      if (result.code === "too-many") {
        sawFull = true;
        skipped += 1;
        continue;
      }
      if (added > 0) return { ok: false, code: result.code, name: result.name, child: result.child, parent: result.parent, structureId: result.structureId };
      return result;
    }
    if (added === 0) {
      if (sawDup) return { ok: false, code: "dup-place", name: pieces.length === 1 ? pieces[0] : undefined };
      if (sawFull) return { ok: false, code: "too-many" };
      if (sawLong) return { ok: false, code: "short-name" };
      return { ok: false, code: "need-place-name" };
    }
    return { ok: true, added, skipped };
  });
}

export async function renamePlaceRecord(
  stage: DataStage,
  person: Person,
  projectId: string,
  placeId: string,
  name: string,
): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    return renamePlace(project, placeId, name);
  });
}

export async function removePlaceRecord(stage: DataStage, person: Person, projectId: string, placeId: string): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    return removePlace(project, placeId);
  });
}

let fileWrite = Promise.resolve();

function withFileWrite<T>(fn: () => T): Promise<T> {
  const run = fileWrite.then(fn, fn);
  fileWrite = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** `rowsOf` names the one project whose records this change reads or rewrites. */
async function update<T extends { ok: boolean }>(stage: DataStage, fn: (store: StoreFile) => T, rowsOf?: string): Promise<T> {
  if (process.env.COOPAI_STORE) {
    const rows = rowsOf !== undefined;
    return withFileWrite(() => {
      const draft = rows ? readFullFileStore() : readFileShell();
      const before = settleStore(draft);
      populateAccounts(draft);
      const result = fn(draft);
      const after = settleStore(draft);
      populateAccounts(draft);
      const versionIds = [...before.versionIds, ...after.versionIds];
      if (result.ok || before.changed || after.changed) {
        writeSplitStore(draft, rows);
        dropRecordIds(versionIds);
      }
      forgetInRequest(`store:${stage}`);
      return result;
    });
  }
  if (rowsOf === undefined) {
    const trial = structuredClone(await readShell(stage));
    const outcome = apply(trial, fn);
    if (!outcome.changed) return outcome.result;
  }
  try {
    return await transaction(async (query) => {
      const draft = await lockStore(query, stage);
      const project = rowsOf === undefined ? undefined : draft.projects.find((item) => item.id === rowsOf);
      const loaded = new Map<string, string>();
      if (project) {
        const bag = await readRecordRows(query, stage, versionIdsOf([project]));
        putRecords({ projects: [project] }, bag);
        for (const [id, records] of Object.entries(bag)) loaded.set(id, JSON.stringify(records));
      }
      const held = new Set(versionIdsOf(draft.projects));
      const outcome = apply(draft, fn);
      if (!outcome.changed) return outcome.result;
      if (outcome.save) {
        if (project) await saveRows(query, stage, project, loaded);
        const live = new Set(versionIdsOf(draft.projects));
        await dropRows(query, stage, [...held].filter((id) => !live.has(id)));
        await saveStore(query, stage, draft, outcome);
      }
      return outcome.result;
    });
  } finally {
    forgetInRequest(`store:${stage}`);
  }
}

function apply<T extends { ok: boolean }>(draft: StoreFile, fn: (store: StoreFile) => T) {
  const original = JSON.stringify(draft);
  const accounts = new Map((draft.accounts ?? []).map((row) => [row.id, JSON.stringify(row)]));
  const before = settleStore(draft);
  populateAccounts(draft);
  const result = fn(draft);
  const after = settleStore(draft);
  populateAccounts(draft);
  const save = result.ok || before.changed || after.changed;
  const document = JSON.stringify(draft);
  return {
    result,
    save,
    changed: save && (document !== original || (draft.audit ?? []).length > 0),
    accounts: (draft.accounts ?? []).filter((row) => accounts.get(row.id) !== JSON.stringify(row)),
  };
}

async function lockStore(query: Query, stage: DataStage) {
  const select = () => query<{ document: unknown }>("select document from app_store where stage = $1 for update", [stage]);
  let stored = await select();
  if (!stored[0]) {
    await query("insert into app_store (stage, document) values ($1, '{\"projects\":[]}'::jsonb) on conflict (stage) do nothing", [stage]);
    stored = await select();
  }
  let draft = normalize(stored[0]?.document);
  if (inlineParts(draft)) {
    await query("select app_store_split($1)", [stage]);
    draft = normalize((await select())[0]?.document);
  }
  if (inlineRecords(draft)) {
    for (const project of draft.projects) await saveRows(query, stage, project, new Map(), true);
    await writeDocument(query, stage, draft);
  }
  return draft;
}

const inlineParts = (store: StoreFile) => (store.chats ?? []).length > 0 || (store.audit ?? []).length > 0;

async function saveStore(query: Query, stage: DataStage, draft: StoreFile, outcome: { accounts: AccountRow[] }) {
  await appendAudit(query, stage, draft.audit ?? []);
  await writeDocument(query, stage, draft);
  if (outcome.accounts.length) await persistAccounts(outcome.accounts, query);
}

async function writeDocument(query: Query, stage: DataStage, draft: StoreFile) {
  stripRecords(draft);
  const { chats: _chats, audit: _audit, ...document } = draft;
  await query("update app_store set document = $2::jsonb where stage = $1", [stage, JSON.stringify(document)]);
}

function versionIdsOf(projects: Project[]) {
  return projects.flatMap((project) => project.datasets.flatMap((dataset) => (dataset.versions ?? []).map((version) => version.id)));
}

async function saveRows(query: Query, stage: DataStage, project: Project, loaded: Map<string, string>, inlineOnly = false) {
  for (const dataset of project.datasets) {
    for (const version of dataset.versions ?? []) {
      const records = version.records ?? [];
      if (inlineOnly && records.length === 0) continue;
      summarize(version);
      version.records = [];
      const text = JSON.stringify(records);
      if (loaded.get(version.id) === text) continue;
      version.revision = crypto.randomUUID();
      recordCache.drop(stage, version.id);
      await query(
        "insert into app_records (stage, version_id, records) values ($1, $2, $3::jsonb) on conflict (stage, version_id) do update set records = excluded.records",
        [stage, version.id, text],
      );
    }
  }
}

async function dropRows(query: Query, stage: DataStage, ids: string[]) {
  if (ids.length === 0) return;
  for (const id of ids) recordCache.drop(stage, id);
  await query("delete from app_records where stage = $1 and version_id = any($2::text[])", [stage, ids]);
}

export async function inviteMemberRecord(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { name: string; email: string; role: string },
): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const closed = refuseProjectPeople(store, person);
    if (closed) return closed;
    const held = customerHoldingEmail(store.customers ?? [], input.email);
    if (held && held.id !== project.customerId) return { ok: false, code: "dup-customer" };
    const invited = inviteMember(project, { ...input, id: crypto.randomUUID(), actor: person });
    if (!invited.ok) return invited;
    return placeInvite(store, project, input.email, input.name);
  });
}

export async function invitePeopleRecord(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { people: string; role: string },
): Promise<Added | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const closed = refuseProjectPeople(store, person);
    if (closed) return closed;
    if (!isRole(input.role)) return { ok: false, code: "bad-role" };
    const lines = personLines(input.people);
    if (lines.length === 0) return { ok: false, code: "need-person-name" };
    let added = 0;
    let skipped = 0;
    let sawName = false;
    let sawLong = false;
    let sawEmail = false;
    let sawBad = false;
    let sawDup = false;
    for (const line of lines) {
      const held = customerHoldingEmail(store.customers ?? [], line.email);
      if (held && held.id !== project.customerId) return { ok: false, code: "dup-customer" };
      const result = inviteMember(project, {
        id: crypto.randomUUID(),
        name: line.name,
        email: line.email,
        role: input.role,
        actor: person,
      });
      if (result.ok) {
        const placed = placeInvite(store, project, line.email, line.name);
        if (!placed.ok) {
          project.members = project.members.filter((member) => member.email !== line.email);
          if (placed.code === "dup-customer") return placed;
          skipped += 1;
          sawDup = true;
          continue;
        }
        added += 1;
        continue;
      }
      if (result.code === "need-person-name") sawName = true;
      else if (result.code === "short-name") sawLong = true;
      else if (result.code === "need-email") sawEmail = true;
      else if (result.code === "bad-email") sawBad = true;
      else if (result.code === "dup-person") sawDup = true;
      else return result;
      skipped += 1;
    }
    if (added === 0) {
      if (sawDup) return { ok: false, code: "dup-person" };
      if (sawBad) return { ok: false, code: "bad-email" };
      if (sawEmail) return { ok: false, code: "need-email" };
      if (sawLong) return { ok: false, code: "short-name" };
      if (sawName) return { ok: false, code: "need-person-name" };
      return { ok: false, code: "need-person-name" };
    }
    return { ok: true, added, skipped };
  });
}

export async function renameMemberRecord(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { memberId: string; name: string },
): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const closed = refuseProjectPeople(store, person);
    if (closed) return closed;
    return renameMember(project, { ...input, actor: person });
  });
}

export async function setMemberRoleRecord(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { memberId: string; role: string },
): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const closed = refuseProjectPeople(store, person);
    if (closed) return closed;
    return setMemberRole(project, { ...input, actor: person });
  });
}

export async function removeMemberRecord(stage: DataStage, person: Person, projectId: string, memberId: string): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const closed = refuseProjectPeople(store, person);
    if (closed) return closed;
    return removeMember(project, { memberId, actor: person });
  });
}

export async function beginImport(
  stage: DataStage,
  person: Person,
  projectId: string,
  draft: ImportDraft,
): Promise<Ok | Fail> {
  const named = datasetName(draft.datasetName);
  if (!named.ok) return named;
  if (!isDateOrder(draft.dateOrder)) return { ok: false, code: "bad-order" };
  const existing = await projectShell(stage, projectId, person);
  const saved = existing?.datasets.find((item) => item.name.toLowerCase() === named.name.toLowerCase()) ?? null;
  const missing = missingRequiredHeader(draft.headers, saved);
  if (saved && missing) {
    const recorded = await update(stage, (store) => {
      const project = heldProject(store, projectId, person);
      const dataset = project?.datasets.find((item) => item.name.toLowerCase() === named.name.toLowerCase());
      if (!project || !dataset) return { ok: false, code: "missing-project" };
      const gate = mayImport(seatRole(store, project, person));
      if (!gate.ok) return gate;
      dataset.rejections.push({
        id: crypto.randomUUID(),
        exportDate: draft.exportDate,
        rejectedAt: new Date().toISOString(),
        rejectedBy: displayName(person),
        fileName: draft.fileName,
        reason: `Missing the ${missing} column.`,
      });
      project.draft = null;
      return { ok: true };
    });
    if (!recorded.ok) return recorded;
    return { ok: false, code: "rejected-file", name: missing };
  }
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    if (needsFirstSchedule(project) && asPreset(draft.preset || "") !== "p6-schedule") {
      return { ok: false, code: "need-schedule-first" };
    }
    project.draft = {
      ...draft,
      datasetName: named.name,
      preset: asPreset(draft.preset || ""),
      valuesConfirmed: false,
      leftAt: "upload",
    };
    return { ok: true };
  });
}

export async function saveImportSetup(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { exportDate: string; dateOrder: string },
): Promise<Ok | Fail> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.exportDate)) return { ok: false, code: "need-export-date" };
  if (!isDateOrder(input.dateOrder)) return { ok: false, code: "bad-order" };
  const dateOrder = input.dateOrder;
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project?.draft) return { ok: false, code: "missing-import" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    project.draft.exportDate = input.exportDate;
    project.draft.dateOrder = dateOrder;
    return { ok: true };
  });
}

export async function saveColumns(
  stage: DataStage,
  person: Person,
  projectId: string,
  columns: ColumnChoice[],
): Promise<Ok | Fail> {
  if (columns.some((column) => !isColumnPick(column.use))) return { ok: false, code: "need-choice" };
  const projectDraft = (await projectShell(stage, projectId, person))?.draft;
  const gate = columnGate(columns, projectDraft?.preset || "");
  if (!gate.ok) return gate;
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project?.draft) return { ok: false, code: "missing-import" };
    const allowed = mayImport(seatRole(store, project, person));
    if (!allowed.ok) return allowed;
    if (columns.length !== project.draft.headers.length) return { ok: false, code: "need-choice" };
    const changed = columns.some((column, index) => column.use !== project.draft?.columns[index]?.use);
    project.draft.columns = columns.map((column, index) => ({
      header: project.draft?.headers[index] ?? column.header,
      use: column.use,
    }));
    if (changed) {
      project.draft.valuesConfirmed = false;
      project.draft.places = [];
      project.draft.statuses = [];
      project.draft.trades = [];
      project.draft.companies = [];
      delete project.draft.modelNames;
      delete project.draft.placeRecommend;
      delete project.draft.treeConfirmed;
      const customer = customerFor(store.customers ?? [], person);
      if (customer) writeAudit(store, customer.id, person, `Changed the mapping on ${project.draft.datasetName}`, { action: "mapping-change" });
    }
    return { ok: true };
  });
}

export async function saveValues(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { places: { raw: string; to: string }[]; statuses: { raw: string; to: string }[]; trades: { raw: string; to: string }[]; companies: { raw: string; to: string }[] },
): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project?.draft) return { ok: false, code: "missing-import" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const saved = project.datasets.find((item) => item.name.toLowerCase() === project.draft?.datasetName.toLowerCase()) ?? null;
    const places = valueRows(project.draft, project, saved, "places");
    const statuses = valueRows(project.draft, project, saved, "statuses");
    const trades = valueRows(project.draft, project, saved, "trades");
    const companies = valueRows(project.draft, project, saved, "companies");
    const placeIds = new Set(project.locations.map((place) => place.id));
    const tradeNames = new Set(project.trades);
    const companyNames = new Set(project.companies);
    project.draft.places = savedChoices(places, input.places)
      .map((choice) => ({ raw: choice.raw, to: finishedPlaceId(choice.raw, choice.to, project.locations, project.ranks) }))
      .filter((choice) => choice.to && placeIds.has(choice.to));
    project.draft.statuses = savedChoices(statuses, input.statuses).filter((choice) => isMeaning(choice.to));
    project.draft.trades = savedChoices(trades, input.trades).filter((choice) => tradeNames.has(choice.to));
    project.draft.companies = savedChoices(companies, input.companies).filter((choice) => companyNames.has(choice.to));
    project.draft.valuesConfirmed = true;
    const customer = customerFor(store.customers ?? [], person);
    if (customer) writeAudit(store, customer.id, person, `Changed the mapping on ${project.draft.datasetName}`, { action: "mapping-change" });
    return { ok: true };
  });
}

export async function addMissingDoxelPlaces(stage: DataStage, person: Person, projectId: string): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project?.draft) return { ok: false, code: "missing-import" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    if (project.draft.preset !== "doxel-progress") return { ok: false, code: "missing-import" };
    const missing = missingDoxelPlaces(project.draft, project);
    for (const item of missing) {
      const name = item.room.trim();
      if (!name || name.length > 80 || project.locations.length >= 400) continue;
      if (project.locations.some((place) => place.parentId === item.floorId && place.name.trim() === name)) continue;
      const id = crypto.randomUUID();
      project.locations.push({ id, name, rank: item.rank, parentId: item.floorId });
      const raw = doxelPlaceKey(item.floor, item.room);
      const at = project.draft.places.findIndex((choice) => choice.raw === raw);
      if (at < 0) project.draft.places.push({ raw, to: id });
      else project.draft.places[at] = { raw, to: id };
    }
    return { ok: true };
  });
}

export async function addMissingValues(
  stage: DataStage,
  person: Person,
  projectId: string,
  confirmed: ConfirmedValue[],
): Promise<Added | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project?.draft) return { ok: false, code: "missing-import" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const result = applyMissingValues(project, confirmed);
    matchAddedValues(project);
    if (result.added === 0) {
      if (result.reason === "Use a shorter name.") return { ok: false, code: "short-name" };
      if (result.reason === "This project already has 400 places.") return { ok: false, code: "too-many" };
      if (result.reason === "This list already has 200 names.") return { ok: false, code: "too-many-names" };
      if (result.reason === "Choose the kind of place." || result.reason === "Choose where this place sits.") {
        return { ok: false, code: "need-place-choice" };
      }
      return { ok: false, code: "need-place-name" };
    }
    return { ok: true, added: result.added, skipped: result.skipped };
  });
}

export async function addMissingQualityPlaces(
  stage: DataStage,
  person: Person,
  projectId: string,
  datasetId: string,
  confirmed: ConfirmedValue[],
): Promise<Added | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const dataset = project.datasets.find((item) => item.id === datasetId);
    const current = dataset?.versions.find((version) => version.current);
    if (!dataset || !current) return { ok: false, code: "missing-import" };
    const result = applyMissingValues(project, confirmed.filter((item) => item.kind === "place"));
    for (const record of current.records) {
      if (!record.locationRaw || record.placeId) continue;
      const placeId = qualityPlaceId(dataset.preset, record.locationRaw, project.locations);
      if (!placeId) continue;
      record.placeId = placeId;
      dataset.places = dataset.places.filter((choice) => choice.raw !== record.locationRaw);
      dataset.places.push({ raw: record.locationRaw, to: placeId });
    }
    if (result.added === 0) {
      if (result.reason === "Use a shorter name.") return { ok: false, code: "short-name" };
      if (result.reason === "This project already has 400 places.") return { ok: false, code: "too-many" };
      if (result.reason === "Choose the kind of place." || result.reason === "Choose where this place sits.") {
        return { ok: false, code: "need-place-choice" };
      }
      return { ok: false, code: "need-place-name" };
    }
    return { ok: true, added: result.added, skipped: result.skipped };
  }, projectId);
}

function qualityPlaceId(preset: string, raw: string, locations: Project["locations"]) {
  if (preset === "doxel-progress") {
    const [floor = "", room = ""] = raw.split(" · ");
    return matchDoxelPlace(floor, room, locations);
  }
  if (locationUnconfirmed(raw)) return "";
  return fillPlace(raw, locations).placeId;
}

export async function addMissingSchedulePlaces(stage: DataStage, person: Person, projectId: string): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project?.draft) return { ok: false, code: "missing-import" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    if (project.draft.preset !== "p6-schedule") return { ok: false, code: "missing-import" };
    const missing = missingSchedulePlaces(project.draft, project);
    for (const item of missing) {
      const name = item.room.trim();
      if (!name || name.length > 80 || project.locations.length >= 400) continue;
      if (item.rank === "Level" && project.locations.some((place) => place.rank === "Level" && place.name.trim().toLowerCase() === name.toLowerCase())) continue;
      if (project.locations.some((place) => place.parentId === item.floorId && place.name.trim() === name)) continue;
      const added = addPlace(project, { id: crypto.randomUUID(), name, rank: item.rank, parentId: item.floorId });
      if (!added.ok) continue;
    }
    const index = project.draft.columns.findIndex((column) => column.use === "location");
    if (index < 0) return { ok: true };
    const seen = new Set<string>();
    for (const row of project.draft.rows) {
      const raw = (row[index] ?? "").trim();
      if (!raw || seen.has(raw)) continue;
      seen.add(raw);
      const placeId = fillPlace(raw, project.locations).placeId;
      if (!placeId) continue;
      const at = project.draft.places.findIndex((choice) => choice.raw === raw);
      if (at < 0) project.draft.places.push({ raw, to: placeId });
      else if (!project.draft.places[at]?.to) project.draft.places[at] = { raw, to: placeId };
    }
    return { ok: true };
  });
}

export async function saveMatchRecord(
  stage: DataStage,
  person: Person,
  projectId: string,
  kind: "places" | "statuses" | "trades" | "companies",
  raw: string,
  to: string,
): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project?.draft) return { ok: false, code: "missing-import" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const saved = project.datasets.find((item) => item.name.toLowerCase() === project.draft?.datasetName.toLowerCase()) ?? null;
    const rows = valueRows(project.draft, project, saved, kind);
    if (!rows.some((row) => row.raw === raw)) return { ok: false, code: "missing-import" };
    const allowed =
      to === "" ||
      (kind === "places" && finishedPlaceId(raw, to, project.locations, project.ranks) === to) ||
      (kind === "statuses" && isMeaning(to)) ||
      (kind === "trades" && project.trades.includes(to)) ||
      (kind === "companies" && project.companies.includes(to));
    if (!allowed) return { ok: false, code: "missing-import" };
    const choices = project.draft[kind];
    const at = choices.findIndex((choice) => choice.raw === raw);
    if (at < 0) choices.push({ raw, to });
    else choices[at] = { raw, to };
    const customer = customerFor(store.customers ?? [], person);
    if (customer && project.draft) writeAudit(store, customer.id, person, `Changed the mapping on ${project.draft.datasetName}`, { action: "mapping-change" });
    return { ok: true };
  });
}

export async function acceptImport(
  stage: DataStage,
  person: Person,
  projectId: string,
  input: { scope?: string; oneTrade?: boolean } = {},
): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project?.draft) return { ok: false, code: "missing-import" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const columns = columnGate(project.draft.columns, project.draft.preset || "");
    if (!columns.ok) return columns;
    if (needsConfirmPlaces(project)) return { ok: false, code: "need-places" };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(project.draft.exportDate)) return { ok: false, code: "need-export-date" };
    const preset = project.draft.preset || "";
    const tradeIndex = project.draft.columns.findIndex((column) => column.use === "trade");
    const trades = tradeIndex < 0 ? [] : distinctTrades(project.draft.rows.map((row) => row[tradeIndex] ?? ""));
    const scope = input.scope ?? "";
    const oneTrade = Boolean(input.oneTrade) || scope === "one-trade";
    const labeled = scopeGate(preset, trades, scope, oneTrade);
    if (!labeled.ok) return labeled;
    const label = scopeLabel(scope, oneTrade);
    const saved = project.datasets.find((item) => item.name.toLowerCase() === project.draft?.datasetName.toLowerCase()) ?? null;
    const review = reviewImport(project, project.draft, saved);
    const acceptedAt = new Date().toISOString();
    const dataset = saved ?? {
      id: crypto.randomUUID(),
      name: project.draft.datasetName,
      preset,
      dateOrder: project.draft.dateOrder,
      columns: [],
      places: [],
      statuses: [],
      trades: [],
      companies: [],
      versions: [],
      rejections: [],
    };
    if (!saved) project.datasets.push(dataset);
    dataset.dateOrder = project.draft.dateOrder;
    dataset.preset = preset;
    dataset.columns = project.draft.columns.flatMap((column) =>
      column.use === "" ? [] : [{ header: column.header, use: column.use }],
    );
    dataset.places = project.draft.places;
    dataset.statuses = project.draft.statuses;
    dataset.trades = project.draft.trades;
    dataset.companies = project.draft.companies;
    const same = dataset.versions.find((item) => item.exportDate === project.draft?.exportDate);
    if (same) {
      same.records = review.records;
      same.acceptedAt = acceptedAt;
      same.acceptedBy = displayName(person);
      same.fileName = project.draft.fileName;
      same.label = label;
      same.scheduleDates = preset === "p6-schedule" ? "current" : same.scheduleDates;
      same.needsScheduleReimport = false;
    } else {
      dataset.versions.push({
        id: crypto.randomUUID(),
        exportDate: project.draft.exportDate,
        acceptedAt,
        acceptedBy: displayName(person),
        fileName: project.draft.fileName,
        label,
        current: false,
        records: review.records,
        scheduleDates: preset === "p6-schedule" ? "current" : undefined,
      });
    }
    for (const item of dataset.versions) item.current = item.exportDate === project.draft?.exportDate;
    const fileName = project.draft.fileName;
    const datasetName = project.draft.datasetName;
    project.draft = null;
    const customer = customerFor(store.customers ?? [], person);
    if (customer) writeAudit(store, customer.id, person, `Imported ${fileName || datasetName}`, { action: "file-import" });
    return { ok: true };
  }, projectId);
}

export async function addProjectName(
  stage: DataStage,
  person: Person,
  projectId: string,
  list: "trades" | "companies",
  value: string,
): Promise<Added | Fail> {
  const pieces = listPieces(value);
  const empty = list === "trades" ? "need-trade-name" : "need-company-name";
  const dup = list === "trades" ? "dup-trade" : "dup-company";
  if (pieces.length === 0) return { ok: false, code: empty };
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const names = project[list];
    let added = 0;
    let skipped = 0;
    let sawDup = false;
    let sawLong = false;
    let sawFull = false;
    for (const name of pieces) {
      if (name.length > 80) {
        skipped += 1;
        sawLong = true;
        continue;
      }
      if (names.some((item) => item.toLowerCase() === name.toLowerCase())) {
        skipped += 1;
        sawDup = true;
        continue;
      }
      if (names.length >= 200) {
        skipped += 1;
        sawFull = true;
        continue;
      }
      names.push(name);
      added += 1;
    }
    if (added === 0) {
      if (sawDup) return { ok: false, code: dup };
      if (sawFull) return { ok: false, code: "too-many-names" };
      if (sawLong) return { ok: false, code: "short-name" };
      return { ok: false, code: empty };
    }
    return { ok: true, added, skipped };
  });
}

export async function renameProjectName(
  stage: DataStage,
  person: Person,
  projectId: string,
  list: "trades" | "companies",
  from: string,
  value: string,
): Promise<Ok | Fail> {
  const name = cleanName(value);
  const empty = list === "trades" ? "need-trade-name" : "need-company-name";
  const dup = list === "trades" ? "dup-trade" : "dup-company";
  if (!name) return { ok: false, code: empty };
  if (name.length > 80) return { ok: false, code: "short-name" };
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayAdmin(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const names = project[list];
    const index = names.findIndex((item) => item === from);
    if (index < 0) return { ok: false, code: empty };
    if (names.some((item, at) => at !== index && item.toLowerCase() === name.toLowerCase())) {
      return { ok: false, code: dup };
    }
    names[index] = name;
    retargetName(project, list, from, name);
    return { ok: true };
  }, projectId);
}

function retargetName(project: Project, list: "trades" | "companies", from: string, to: string) {
  const field = list === "trades" ? "trade" : "company";
  const rewrite = (choices: { raw: string; to: string }[]) => {
    for (const choice of choices) if (choice.to === from) choice.to = to;
  };
  for (const dataset of project.datasets) {
    rewrite(dataset[list]);
    for (const version of dataset.versions) {
      for (const record of version.records) {
        if (record[field] === from) record[field] = to;
      }
    }
  }
  if (project.draft) rewrite(project.draft[list]);
}

export async function matchCurrentPlaces(
  stage: DataStage,
  person: Person,
  projectId: string,
  datasetId: string,
  pairs: { raw: string; to: string }[],
): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const dataset = project.datasets.find((item) => item.id === datasetId);
    const current = dataset?.versions.find((version) => version.current);
    if (!dataset || !current) return { ok: false, code: "missing-import" };
    const ids = new Set(project.locations.map((place) => place.id));
    for (const pair of pairs) {
      if (!pair.raw) continue;
      dataset.places = dataset.places.filter((choice) => choice.raw !== pair.raw);
      if (pair.to && ids.has(pair.to)) dataset.places.push({ raw: pair.raw, to: pair.to });
      for (const record of current.records) {
        if (record.locationRaw !== pair.raw) continue;
        record.placeId = pair.to && ids.has(pair.to) ? pair.to : null;
      }
    }
    const customer = customerFor(store.customers ?? [], person);
    if (customer) writeAudit(store, customer.id, person, `Changed the mapping on ${dataset.name}`, { action: "mapping-change" });
    return { ok: true };
  }, projectId);
}

export async function portfolioDashboards(stage: DataStage, person: Person) {
  const store = await readShell(stage);
  const customer = customerFor(store.customers ?? [], person);
  if (!customer || lockOn(store, person)) return [];
  return customerDashboards(store, customer.id).filter((board) => savedBy(board, person));
}

export async function projectDashboards(stage: DataStage, person: Person, projectId: string) {
  const store = await readShell(stage);
  const project = heldProject(store, projectId, person);
  if (!project) return [];
  return (project.dashboards ?? []).filter((board) => savedBy(board, person));
}

export async function createDashboard(stage: DataStage, person: Person, projectId: string, name: string): Promise<Created | Fail> {
  const named = cleanName(name);
  if (!named) return { ok: false, code: "need-dashboard-name" };
  if (named.length > 80) return { ok: false, code: "short-name" };
  return update(stage, (store) => {
    const gate = builder(store, person, projectId);
    if (!gate.ok) return gate;
    const list = boards(store, projectId, person);
    if (!list) return { ok: false, code: "missing-project" };
    const visible = (projectId ? list : list.filter((item) => item.customerId === customerFor(store.customers ?? [], person)?.id)).filter((item) =>
      savedBy(item, person),
    );
    if (visible.some((item) => item.name.toLowerCase() === named.toLowerCase())) return { ok: false, code: "dup-dashboard" };
    if (visible.length >= 30) return { ok: false, code: "too-many-dashboards" };
    const id = crypto.randomUUID();
    const customer = customerFor(store.customers ?? [], person);
    list.push({
      id,
      name: named,
      owner: displayName(person).slice(0, 80),
      ownerSub: person.sub,
      customerId: projectId ? undefined : customer?.id,
      charts: [],
    });
    return { ok: true, id };
  });
}

export async function saveChart(
  stage: DataStage,
  person: Person,
  projectId: string,
  dashboardId: string,
  input: { title: string; question: string; calls?: SavedCall[] },
): Promise<Ok | Fail> {
  const title = cleanName(input.title);
  const question = input.question.replace(/\s+/g, " ").trim().slice(0, 2000);
  if (!title) return { ok: false, code: "need-chart" };
  if (!question) return { ok: false, code: "need-chart" };
  return update(stage, (store) => {
    const gate = builder(store, person, projectId);
    if (!gate.ok) return gate;
    const dashboard = ownedBoard(store, person, projectId, dashboardId);
    if (!dashboard || !savedBy(dashboard, person)) return { ok: false, code: "missing-dashboard" };
    if (dashboard.charts.length >= 12) return { ok: false, code: "too-many-charts" };
    dashboard.charts.push({ id: crypto.randomUUID(), title: title.slice(0, 80), question, ...(input.calls?.length ? { calls: input.calls } : {}) });
    return { ok: true };
  });
}

export async function rememberChartCalls(stage: DataStage, person: Person, projectId: string, dashboardId: string, chartId: string, calls: SavedCall[]) {
  await update(stage, (store) => {
    const dashboard = ownedBoard(store, person, projectId, dashboardId);
    const chart = dashboard && savedBy(dashboard, person) ? dashboard.charts.find((item) => item.id === chartId) : undefined;
    if (chart && !chart.calls?.length && calls.length) chart.calls = calls;
    return { ok: true };
  });
}

export async function removeChart(stage: DataStage, person: Person, projectId: string, dashboardId: string, chartId: string): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const gate = builder(store, person, projectId);
    if (!gate.ok) return gate;
    const dashboard = ownedBoard(store, person, projectId, dashboardId);
    if (!dashboard || !savedBy(dashboard, person)) return { ok: false, code: "missing-dashboard" };
    dashboard.charts = dashboard.charts.filter((chart) => chart.id !== chartId);
    return { ok: true };
  });
}

export async function removeDashboard(stage: DataStage, person: Person, projectId: string, dashboardId: string): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const gate = builder(store, person, projectId);
    if (!gate.ok) return gate;
    const list = boards(store, projectId, person);
    if (!list) return { ok: false, code: "missing-project" };
    const dashboard = ownedBoard(store, person, projectId, dashboardId);
    if (!dashboard || !savedBy(dashboard, person)) return { ok: false, code: "missing-dashboard" };
    const before = list.length;
    const next = list.filter((item) => item.id !== dashboardId);
    if (next.length === before) return { ok: false, code: "missing-dashboard" };
    if (projectId) {
      const project = heldProject(store, projectId, person);
      if (project) project.dashboards = next;
    } else store.dashboards = next;
    return { ok: true };
  });
}

export function savedBy(dashboard: Dashboard, person: Person) {
  if (dashboard.ownerSub) return dashboard.ownerSub === person.sub;
  return dashboard.owner === displayName(person);
}

function boards(store: StoreFile, projectId: string, person?: Person): Dashboard[] | null {
  if (!projectId) {
    if (!store.dashboards) store.dashboards = [];
    return store.dashboards;
  }
  const project = person ? heldProject(store, projectId, person) : store.projects.find((item) => item.id === projectId);
  if (!project) return null;
  if (!project.dashboards) project.dashboards = [];
  return project.dashboards;
}

function ownedBoard(store: StoreFile, person: Person, projectId: string, dashboardId: string) {
  const dashboard = boards(store, projectId, person)?.find((item) => item.id === dashboardId);
  if (!dashboard) return null;
  if (!projectId) {
    const customer = customerFor(store.customers ?? [], person);
    if (!customer || dashboard.customerId !== customer.id) return null;
  }
  return dashboard;
}

function builder(store: StoreFile, person: Person, projectId: string): Ok | Fail {
  if (!projectId) {
    const customer = customerFor(store.customers ?? [], person);
    if (!customer || lockOn(store, person)) return { ok: false, code: "missing-project" };
    const allowed = store.projects.some((project) => maySave(roleOnProject(customer, project, person)));
    return allowed ? { ok: true } : { ok: false, code: "dashboard-role" };
  }
  const project = heldProject(store, projectId, person);
  if (!project) return { ok: false, code: "missing-project" };
  if (!maySave(seatRole(store, project, person))) return { ok: false, code: "dashboard-role" };
  return { ok: true };
}

export async function removeDataset(stage: DataStage, person: Person, projectId: string, datasetId: string): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    const before = project.datasets.length;
    project.datasets = project.datasets.filter((dataset) => dataset.id !== datasetId);
    if (project.datasets.length === before) return { ok: false, code: "missing-project" };
    return { ok: true };
  }, projectId);
}

export async function rememberImportStep(
  stage: DataStage,
  person: Person,
  projectId: string,
  step: "upload" | "columns" | "places" | "values" | "review",
): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project?.draft) return { ok: false, code: "missing-import" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    project.draft.leftAt = step;
    return { ok: true };
  });
}

export async function cancelImport(stage: DataStage, person: Person, projectId: string): Promise<Ok | Fail> {
  return update(stage, (store) => {
    const project = heldProject(store, projectId, person);
    if (!project) return { ok: false, code: "missing-project" };
    const gate = mayImport(seatRole(store, project, person));
    if (!gate.ok) return gate;
    project.draft = null;
    return { ok: true };
  });
}

function readShell(stage: DataStage): Promise<StoreFile> {
  return oncePerRequest(`store:${stage}`, () => loadShell(stage));
}

async function loadShell(stage: DataStage): Promise<StoreFile> {
  if (process.env.COOPAI_STORE) {
    const store = readFileShell();
    const sweep = settleStore(store);
    const accountsChanged = populateAccounts(store);
    if (sweep.changed || accountsChanged) {
      writeFileStore(store);
      dropRecordIds(sweep.versionIds);
    }
    return store;
  }
  const rows = await sql<{ document: unknown }>("select document from app_store where stage = $1", [stage]);
  const store = normalize(rows[0]?.document);
  if (!inlineParts(store) && !inlineRecords(store)) {
    const original = JSON.stringify(store);
    const sweep = settleStore(store);
    const accountsChanged = populateAccounts(store);
    if (!(sweep.changed || accountsChanged) || JSON.stringify(store) === original) return store;
  }
  return transaction(async (query) => {
    const draft = await lockStore(query, stage);
    const held = versionIdsOf(draft.projects);
    const outcome = apply(draft, () => ({ ok: true }));
    if (outcome.changed) {
      const live = new Set(versionIdsOf(draft.projects));
      await dropRows(query, stage, held.filter((id) => !live.has(id)));
      await saveStore(query, stage, draft, outcome);
    }
    draft.audit = [];
    return draft;
  });
}

function readFileStore(): StoreFile {
  const file = fileFor();
  if (!existsSync(file)) return { projects: [] };
  return normalize(JSON.parse(readFileSync(file, "utf8")));
}

function readFileShell(): StoreFile {
  const store = readFileStore();
  if (!inlineRecords(store)) return store;
  writeRecordsFile(takeRecords(store));
  writeFileStore(store);
  return store;
}

function readFullFileStore(): StoreFile {
  const store = readFileShell();
  putRecords(store, readRecordsFile());
  return store;
}

function writeFileStore(store: StoreFile) {
  const file = fileFor();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(store, null, 2));
}

function recordsFile() {
  return `${fileFor()}.records.json`;
}

function readRecordsFile(): Record<string, ImportRecord[]> {
  const file = recordsFile();
  if (!existsSync(file)) return {};
  const parsed = JSON.parse(readFileSync(file, "utf8")) as Record<string, ImportRecord[]>;
  return parsed && typeof parsed === "object" ? parsed : {};
}

function writeRecordsFile(records: Record<string, ImportRecord[]>) {
  const file = recordsFile();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(records));
}

function writeSplitStore(store: StoreFile, rows: boolean) {
  if (rows) {
    const kept = readRecordsFile();
    const next = takeRecords(store);
    const live = new Set(Object.keys(next));
    for (const id of Object.keys(kept)) if (!live.has(id)) delete kept[id];
    writeRecordsFile({ ...kept, ...next });
  } else {
    stripRecords(store);
  }
  writeFileStore(store);
}

async function readRecordRows(query: Query, stage: DataStage, ids: string[]) {
  if (ids.length === 0) return {};
  const rows = await query<{ version_id: string; records: ImportRecord[] }>(
    "select version_id, records from app_records where stage = $1 and version_id = any($2::text[])",
    [stage, ids],
  );
  return Object.fromEntries(rows.map((row) => [row.version_id, Array.isArray(row.records) ? row.records : []])) as Record<string, ImportRecord[]>;
}

function inlineRecords(store: StoreFile) {
  return store.projects.some((project) =>
    project.datasets.some((dataset) => (dataset.versions ?? []).some((version) => (version.records ?? []).length > 0)),
  );
}

function summarize(version: { records?: ImportRecord[]; recordCount?: number; openCount?: number; needsReview?: boolean }) {
  const records = version.records ?? [];
  version.recordCount = records.length;
  version.openCount = records.filter((record) => record.meaning === "open").length;
  version.needsReview = records.some((record) => Boolean(record.locationRaw) && !record.placeId);
}

function takeRecords(store: StoreFile) {
  const bag: Record<string, ImportRecord[]> = {};
  for (const project of store.projects) {
    for (const dataset of project.datasets) {
      for (const version of dataset.versions ?? []) {
        summarize(version);
        bag[version.id] = version.records ?? [];
        version.records = [];
      }
    }
  }
  return bag;
}

function stripRecords(store: StoreFile) {
  for (const project of store.projects) {
    for (const dataset of project.datasets) {
      for (const version of dataset.versions ?? []) {
        if ((version.records ?? []).length > 0) summarize(version);
        version.records = [];
      }
    }
  }
}

function putRecords(store: StoreFile, bag: Record<string, ImportRecord[]>) {
  for (const project of store.projects) {
    for (const dataset of project.datasets) {
      for (const version of dataset.versions ?? []) {
        if (bag[version.id]) version.records = bag[version.id] ?? [];
      }
    }
  }
  repairImportedDates(store);
}

function repairImportedDates(store: StoreFile) {
  for (const project of store.projects) {
    for (const dataset of project.datasets) {
      for (const version of dataset.versions ?? []) {
        if (dataset.preset === "p6-schedule" && version.scheduleDates !== "current") {
          version.needsScheduleReimport = true;
        }
        for (const record of version.records ?? []) fillStoredDates(record, dataset.dateOrder);
      }
    }
  }
}

function normalize(value: unknown): StoreFile {
  const parsed = typeof value === "string" ? (JSON.parse(value) as StoreFile) : (value as StoreFile);
  if (!parsed || !Array.isArray(parsed.projects)) return { projects: [] };
  if (!Array.isArray(parsed.questions)) parsed.questions = [];
  if (!Array.isArray(parsed.dashboards)) parsed.dashboards = [];
  if (!Array.isArray(parsed.chats)) parsed.chats = [];
  for (const project of parsed.projects) {
    if (!Array.isArray(project.members)) project.members = [];
    if (!Array.isArray(project.questions)) project.questions = [];
    if (!Array.isArray(project.datasets)) project.datasets = [];
    if (!Array.isArray(project.dashboards)) project.dashboards = [];
    for (const dataset of project.datasets) {
      if (!Array.isArray(dataset.rejections)) dataset.rejections = [];
      if (!dataset.preset) dataset.preset = "";
      for (const version of dataset.versions ?? []) {
        if (!version.label) version.label = "";
        if (dataset.preset === "p6-schedule" && version.scheduleDates !== "current") version.needsScheduleReimport = true;
      }
    }
    if (project.draft && !project.draft.preset) project.draft.preset = "";
    if (!Array.isArray(project.nameMatches)) project.nameMatches = [];
    if (!Array.isArray(project.keptApart)) project.keptApart = [];
    if (!project.draft) project.draft = null;
  }
  if (!Array.isArray(parsed.customers)) parsed.customers = [];
  if (!Array.isArray(parsed.portfolio)) parsed.portfolio = [];
  if (!Array.isArray(parsed.audit)) parsed.audit = [];
  keepCustomers(parsed);
  keepOperators(parsed);
  return parsed;
}

function keepOperators(store: StoreFile) {
  if (!store.founder || typeof store.founder !== "object") store.founder = { sub: "", email: "", name: "" };
  if (!Array.isArray(store.operators)) store.operators = [];
  if (hasFounder(store) && !findOperator(store.operators, store.founder)) {
    store.operators.unshift({
      sub: store.founder.sub ?? "",
      email: store.founder.email ?? "",
      name: store.founder.name ?? "",
    });
  }
}

function hasFounder(store: StoreFile) {
  return Boolean(store.founder && (store.founder.sub || emailKey(store.founder.email ?? "")));
}

function canBecomeFounder(store: StoreFile, person: Person) {
  const test = (store.customers ?? []).find((customer) => customer.id === TEST_CUSTOMER_ID);
  if (test && test.people.length > 0) return Boolean(customerHolding([test], person) || customerFor([test], person));
  return Boolean(person.sub || emailKey(person.email));
}

function inviteBlocked(store: StoreFile, customer: Customer, email: string, actor: "customer" | "vendor"): Fail | null {
  const current = customerHoldingEmail(store.customers ?? [], email);
  if (current && current.id !== customer.id) return { ok: false, code: "dup-customer" };
  const seat = customer.people.find((item) => emailKey(item.email) === emailKey(email));
  if (seat && personHasAccess(seat)) return { ok: false, code: "dup-invite" };
  if (seat && personStatus(seat) === "suspended") return { ok: false, code: "person-suspended" };
  if (seat && personStatus(seat) === "revoked" && actor === "customer" && heldByVendor(seat)) {
    return { ok: false, code: "vendor-held" };
  }
  if ((customer.invites ?? []).some((item) => emailKey(item.email) === emailKey(email))) return { ok: false, code: "dup-invite" };
  return null;
}

function changePersonAccess(
  store: StoreFile,
  person: Person,
  email: string,
  action: "suspend" | "restore" | "revoke",
  actor: "customer" | "vendor",
  customerId = "",
): Ok | Fail {
  const customer =
    actor === "customer"
      ? customerFor(store.customers ?? [], person)
      : (store.customers ?? []).find((item) => item.id === customerId) ?? null;
  if (!customer || usesLegacyRoles(customer)) return { ok: false, code: actor === "customer" ? "admin-only" : "missing-customer" };
  if (actor === "customer") {
    if (customerRole(customer, person) !== "admin") return { ok: false, code: "admin-only" };
    if (lockOn(store, person)) return { ok: false, code: "missing-project" };
  }
  keepCustomerAccount(customer);
  const seat = customer.people.find((item) => emailKey(item.email) === emailKey(email));
  if (!seat) return { ok: false, code: "missing-person" };
  if (action === "restore") {
    if (personStatus(seat) !== "suspended") return { ok: false, code: "missing-person" };
    if (actor === "customer" && heldByVendor(seat)) return { ok: false, code: "vendor-held" };
    if (seatsFull(customer)) return { ok: false, code: "seats-used" };
    markActive(seat);
    writeAudit(
      store,
      customer.id,
      actor === "vendor" ? vendorActor(person) : person,
      actor === "vendor" ? `CoopAI restored ${seat.email}` : `Restored ${seat.name || seat.email}`,
      { action: "person-restore", targetEmail: seat.email },
    );
    return { ok: true };
  }
  if (!personHasAccess(seat) && !(action === "revoke" && personStatus(seat) === "suspended")) {
    return { ok: false, code: "missing-person" };
  }
  if (action === "revoke" && actor === "customer" && heldByVendor(seat)) return { ok: false, code: "vendor-held" };
  if (personHasAccess(seat) && lastAdminBlocked(customer, seat)) return { ok: false, code: "need-customer-admin" };
  if (action === "suspend") {
    if (!personHasAccess(seat)) return { ok: false, code: "missing-person" };
    markHeld(seat, "suspended", actor);
    writeAudit(
      store,
      customer.id,
      actor === "vendor" ? vendorActor(person) : person,
      actor === "vendor" ? `CoopAI suspended ${seat.email}` : `Suspended ${seat.name || seat.email}`,
      { action: "person-suspend", targetEmail: seat.email },
    );
    return { ok: true };
  }
  markHeld(seat, "revoked", actor);
  writeAudit(
    store,
    customer.id,
    actor === "vendor" ? vendorActor(person) : person,
    actor === "vendor" ? `CoopAI revoked ${seat.email}` : `Revoked ${seat.name || seat.email}`,
    { action: "person-revoke", targetEmail: seat.email },
  );
  return { ok: true };
}

function vendorActor(person: Person): Person {
  return { sub: person.sub, email: person.email, name: person.name?.trim() ? `${person.name} · CoopAI` : "CoopAI" };
}

async function dropSessions(email: string) {
  try {
    const { deleteSessionsForEmail } = await import("./auth");
    await deleteSessionsForEmail(email);
  } catch {
    return;
  }
}

function bindSignedIn(store: StoreFile, person: Person) {
  if (store.founder && samePerson(store.founder, person)) {
    if (person.sub && !store.founder.sub) store.founder.sub = person.sub;
    if (person.email && !store.founder.email) store.founder.email = person.email;
    if (person.name && !store.founder.name) store.founder.name = person.name;
  }
  bindOperator(store.operators ?? [], person);
}

function isOperator(store: StoreFile, person: Person) {
  keepOperators(store);
  bindSignedIn(store, person);
  return Boolean(findOperator(store.operators ?? [], person) || samePerson(store.founder, person));
}

function confirmLink(origin: string, token: string) {
  const base = (publishedHost() ? appPublicOrigin() : origin.replace(/\/$/, "") || appPublicOrigin()).replace(/\/$/, "");
  return `${base}/invite/${token}`;
}

function findInvite(store: StoreFile, token: string) {
  if (!token) return null;
  for (const customer of store.customers ?? []) {
    const invite = (customer.invites ?? []).find((item) => inviteTokenMatches(item.token, token));
    if (invite) return { customer, invite };
  }
  return null;
}

function acceptInviteOnStore(
  store: StoreFile,
  found: { customer: Customer; invite: NonNullable<Customer["invites"]>[number] },
  person: Person,
  now: Date,
): Ok | Fail {
  if (inviteExpired(found.invite, now)) return { ok: false, code: "invite-expired" };
  if (!inviteEmailMatches(found.invite, person)) return { ok: false, code: "invite-email", name: found.invite.email };
  const held = found.customer.people.find((item) => emailKey(item.email) === emailKey(person.email));
  if (held && personStatus(held) === "suspended") return { ok: false, code: "person-suspended" };
  const current = customerHoldingEmail(store.customers ?? [], person.email) ?? customerHolding(store.customers ?? [], person);
  if (current && current.id !== found.customer.id) return { ok: false, code: "dup-customer" };
  const prior = found.customer.people.find(
    (item) => emailKey(item.email) === emailKey(person.email) || (person.sub && item.sub === person.sub),
  );
  const returning = Boolean(prior && personStatus(prior) === "revoked");
  placePerson(store.customers ?? [], found.customer, person);
  const placed = found.customer.people.find((item) => emailKey(item.email) === emailKey(person.email) || (person.sub && item.sub === person.sub));
  if (placed) {
    const role = found.invite.role === "standard" ? "standard" : "admin";
    placed.role = role;
    placed.admin = role === "admin";
    placed.projectIds = returning ? [] : (placed.projectIds ?? []);
    if (found.invite.name) placed.name = found.invite.name;
    markActive(placed);
  }
  found.customer.invites = (found.customer.invites ?? []).filter((item) => item.id !== found.invite.id);
  writeAudit(store, found.customer.id, person, "Accepted the invite", { action: "invite-accept", targetEmail: person.email });
  writeAudit(store, found.customer.id, person, "Signed in", { action: "sign-in", targetEmail: person.email });
  return { ok: true };
}

function cleanDate(value: string) {
  const text = value.trim();
  if (!text) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) return "";
  return text;
}

function refuseProjectPeople(store: StoreFile, person: Person): Fail | null {
  const customer = customerFor(store.customers ?? [], person);
  if (!customer || usesLegacyRoles(customer)) return null;
  return { ok: false, code: "bad-role" };
}

function lockOn(store: StoreFile, person: Person) {
  const customer = customerFor(store.customers ?? [], person);
  return customer ? lockKind(customer, clockToday()) : null;
}

function seatRole(store: StoreFile, project: Project, person: Person) {
  const customer = customerFor(store.customers ?? [], person);
  if (!customer || lockOn(store, person)) return null;
  return roleOnProject(customer, project, person);
}

function visibleProjects(store: StoreFile, person: Person) {
  const customer = customerFor(store.customers ?? [], person);
  if (!customer || lockOn(store, person)) return [];
  return store.projects
    .filter((project) => Boolean(roleOnProject(customer, project, person)))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

function heldProject(store: StoreFile, id: string, person: Person) {
  const customer = customerFor(store.customers ?? [], person);
  if (!customer || lockOn(store, person)) return null;
  const project = store.projects.find((item) => item.id === id);
  if (!project || !roleOnProject(customer, project, person)) return null;
  return project;
}

function chatOpen(store: StoreFile, person: Person, chat: Pick<StoredChat, "projectId" | "customerId">) {
  const customer = customerFor(store.customers ?? [], person);
  if (!customer || lockOn(store, person)) return false;
  if (chat.customerId && chat.customerId !== customer.id) return false;
  if (!chat.projectId) return true;
  return Boolean(heldProject(store, chat.projectId, person));
}

function settleStore(store: StoreFile) {
  const today = clockToday();
  let changed = false;
  const versionIds: string[] = [];
  if (keepAudit(store)) changed = true;
  if (settleInvites(store, clockNow())) changed = true;
  if (migrateTestCustomer(store)) changed = true;
  for (const customer of store.customers ?? []) {
    const settled = settleCustomer(store, customer, today);
    if (settled.changed) changed = true;
    versionIds.push(...settled.versionIds);
  }
  if (keepAudit(store)) changed = true;
  return { changed, versionIds };
}

function settleCustomer(store: StoreFile, customer: Customer, today: string) {
  keepCustomerAccount(customer);
  if (skipsSubscriptionLock(customer)) return { changed: false, versionIds: [] as string[] };
  let changed = false;
  const versionIds: string[] = [];
  const kind = lockKind(customer, today);
  if (kind === "ended") {
    const stopped = endedAccessOn(customer, today);
    if (customer.endedOn !== stopped) {
      customer.endedOn = stopped;
      changed = true;
    }
    if (filesDueForDelete(customer, today)) {
      versionIds.push(...deleteCustomerFiles(store, customer.id));
      customer.filesDeleted = true;
      writeAudit(store, customer.id, "CoopAI", "Deleted files after 90 days", { action: "files-delete" });
      changed = true;
    }
  } else {
    if (customer.endedOn) {
      customer.endedOn = "";
      changed = true;
    }
    if (customer.filesDeleted) {
      customer.filesDeleted = false;
      changed = true;
    }
  }
  return { changed, versionIds };
}

function deleteCustomerFiles(store: StoreFile, customerId: string) {
  const versionIds: string[] = [];
  for (const project of store.projects) {
    if (project.customerId !== customerId) continue;
    for (const dataset of project.datasets) {
      for (const version of dataset.versions ?? []) versionIds.push(version.id);
    }
    project.datasets = [];
    project.draft = null;
  }
  return versionIds;
}

function dropRecordIds(versionIds: string[]) {
  if (versionIds.length === 0 || !process.env.COOPAI_STORE) return;
  const kept = readRecordsFile();
  let changed = false;
  for (const id of versionIds) {
    if (id in kept) {
      delete kept[id];
      changed = true;
    }
  }
  if (changed) writeRecordsFile(kept);
}

function migrateTestCustomer(store: StoreFile) {
  const customer = (store.customers ?? []).find((item) => item.id === TEST_CUSTOMER_ID);
  if (!customer || customer.legacyRoles === false) return false;
  keepCustomerAccount(customer);
  type Acc = { admin: boolean; projectIds: Set<string>; name: string; email: string; sub: string };
  const byKey = new Map<string, Acc>();
  const keyOf = (person: { sub?: string; email?: string }) => person.sub || emailKey(person.email ?? "");
  for (const person of customer.people) {
    const key = keyOf(person);
    if (!key) continue;
    byKey.set(key, {
      admin: person.role === "admin" || person.admin === true,
      projectIds: new Set(person.projectIds ?? []),
      name: person.name,
      email: person.email,
      sub: person.sub,
    });
  }
  for (const project of store.projects) {
    if (project.customerId !== customer.id) continue;
    for (const member of project.members) {
      const key = keyOf(member);
      if (!key) continue;
      const current = byKey.get(key) ?? {
        admin: false,
        projectIds: new Set<string>(),
        name: member.name,
        email: member.email,
        sub: member.sub,
      };
      if (member.role === "admin") current.admin = true;
      else current.projectIds.add(project.id);
      if (member.sub) current.sub = member.sub;
      if (member.email) current.email = member.email;
      if (member.name) current.name = member.name;
      byKey.set(key, current);
    }
  }
  customer.people = [...byKey.values()].map((item) => {
    const role = item.admin ? "admin" : "standard";
    writeAudit(
      store,
      customer.id,
      "CoopAI",
      `Changed ${item.name || item.email} to ${role === "admin" ? "Admin" : "Standard user"}`,
      { action: "role-change", targetEmail: item.email },
    );
    return {
      sub: item.sub,
      email: item.email,
      name: item.name,
      role,
      admin: role === "admin",
      projectIds: role === "admin" ? [] : [...item.projectIds],
    };
  });
  customer.legacyRoles = false;
  return true;
}

function testCustomer(store: StoreFile) {
  store.customers = store.customers ?? [];
  let customer = store.customers.find((item) => item.id === TEST_CUSTOMER_ID);
  if (!customer) {
    customer = { id: TEST_CUSTOMER_ID, name: TEST_CUSTOMER_NAME, people: [] };
    store.customers.push(customer);
  }
  return customer;
}

function placeInvite(store: StoreFile, project: Project, email: string, name: string): Ok | Fail {
  const customer = (store.customers ?? []).find((item) => item.id === project.customerId);
  if (!customer) return { ok: false, code: "missing-project" };
  const person = { sub: "", email, name };
  const current = customerHoldingEmail(store.customers ?? [], email) ?? customerHolding(store.customers ?? [], person);
  if (current && current.id !== customer.id) return { ok: false, code: "dup-customer" };
  placePerson(store.customers ?? [], customer, person);
  return { ok: true };
}

function fileFor() {
  return process.env.COOPAI_STORE || path.join(process.cwd(), "data", "store.json");
}

function stringList(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => cleanName(item))
    .filter(Boolean)
    .slice(0, 200);
}
