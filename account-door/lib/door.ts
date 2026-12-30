import { createHash, timingSafeEqual } from "node:crypto";
import { INVENTED_ACCOUNT } from "./invented";
import { doorKey } from "./runtime-keys";

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export function accountFields() {
  return {
    customer: INVENTED_ACCOUNT.customer,
    project: INVENTED_ACCOUNT.project,
    person: INVENTED_ACCOUNT.person,
  };
}

export async function doorAllows(provided: string | null) {
  let expected = "";
  try {
    expected = await doorKey();
  } catch {
    return false;
  }
  if (!expected || !provided) return false;
  return timingSafeEqual(digest(provided), digest(expected));
}
