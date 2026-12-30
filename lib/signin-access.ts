import { emailKey } from "./members";
import { inviteExpired } from "./invite";
import { emailAccountBlocked } from "./accounts";
import { customerAccountPreflight, prepareCustomerAccounts, readAccountStore } from "./store";
import { dataStage } from "./signin-config";
import type { Person } from "./types";

export async function emailMaySignIn(email: string) {
  const key = emailKey(email);
  if (!key) return false;
  const stage = dataStage();
  await prepareCustomerAccounts(stage);
  const store = await readAccountStore(stage);
  if (emailAccountBlocked(store, key)) return false;
  const person = await personForVerifiedEmail(email);
  return Boolean(person);
}

export async function personForVerifiedEmail(email: string): Promise<Person | null> {
  const key = emailKey(email);
  if (!key) return null;
  const stage = dataStage();
  const { readSignInPeople } = await import("./store");
  const listed = await readSignInPeople(stage);
  const found = listed.people.find((item) => emailKey(item.email) === key);
  if (found) {
    const account = listed.accounts.find((item) => emailKey(item.email) === key);
    return {
      sub: found.sub || account?.id || "",
      email: found.email,
      name: found.name || account?.name || "",
    };
  }
  const invited = listed.invites.find((item) => emailKey(item.email) === key && !inviteExpired(item));
  if (!invited) return null;
  const account = listed.accounts.find((item) => emailKey(item.email) === key);
  return {
    sub: account?.id || "",
    email: invited.email,
    name: invited.name,
  };
}

export async function founderMatchProblem() {
  const stage = dataStage();
  await prepareCustomerAccounts(stage);
  const preflight = await customerAccountPreflight(stage);
  const store = await readAccountStore(stage);
  const { founderRecordProblem } = await import("./accounts");
  return founderRecordProblem(store) || (preflight.conflicts.some((item) => item.kind === "missing-founder") ? "The founder record is missing, so CoopAI sign-in cannot match it." : "");
}
