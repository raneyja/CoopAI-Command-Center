import type { Person } from "../lib/types";

export async function onCustomer(...people: Person[]) {
  const store = await import("../lib/store");
  for (const person of people) {
    const placed = await store.placeOnTestCustomer("production", person);
    if (!placed.ok) throw new Error("The test person could not join the test customer.");
  }
}

export async function onOwnCustomer(person: Person) {
  const store = await import("../lib/store");
  const created = await store.addCustomerRecord("production", { name: `${person.name} Co`, person });
  if (!created.ok) throw new Error("The other customer could not be created.");
}

/** A project that already has a place keeps today’s import. */
export async function keepTodayPlaces(person: Person, projectId: string) {
  const store = await import("../lib/store");
  const project = await store.projectFor("production", projectId, person);
  if (!project || project.locations.length > 0) return;
  const rank = project.ranks[0];
  if (!rank) throw new Error("The project has no place rank.");
  const added = await store.addPlaceRecord("production", person, projectId, { name: "Held place", rank, parentId: "" });
  if (!added.ok) throw new Error("The old import path needs a place.");
}

export async function addStandard(admin: Person, person: Person, projectId: string) {
  const store = await import("../lib/store");
  const invited = await store.inviteCustomerPersonRecord(
    "production",
    admin,
    { name: person.name, email: person.email, role: "standard" },
    "https://coopai.example",
  );
  if (!invited.ok) throw new Error("The standard user could not be invited.");
  const customer = await store.customerSeat("production", admin);
  if (!customer) throw new Error("The admin is not on a customer.");
  const token = await store.inviteTokenFor("production", customer.id, person.email);
  const confirmed = await store.confirmInviteRecord("production", person, token);
  if (!confirmed.ok) throw new Error("The standard user could not confirm.");
  const assigned = await store.assignProjectsRecord("production", admin, person.email, [projectId]);
  if (!assigned.ok) throw new Error("The standard user could not be assigned.");
}
