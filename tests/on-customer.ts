import type { Person } from "../lib/types";

export async function onCustomer(...people: Person[]) {
  const store = await import("../lib/store");
  for (const person of people) {
    const placed = await store.placeOnTestCustomer("production", person);
    if (!placed.ok) throw new Error("The test person could not join the test customer.");
  }
}
