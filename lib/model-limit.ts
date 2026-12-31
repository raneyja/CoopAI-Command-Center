import type { Answer } from "./answer-types";
import { takeRateLimit } from "./rate-limit";
import { coopaiSignInOn } from "./signin-config";

export async function allowModelCall(sub: string) {
  if (!coopaiSignInOn()) return true;
  if (!sub) return false;
  return takeRateLimit(`model:${sub}`, 30, 15 * 60 * 1000);
}

export function heldAnswer(question: string): Answer {
  return {
    question,
    lead: "Try that question again in a few minutes.",
    rest: "",
    scopes: [],
    asOf: "",
    sourceLine: "",
    sources: [],
    visual: "none",
    cardTitle: "",
    list: [],
    evidence: [],
    more: 0,
    rank: [],
    line: [],
    callout: "",
    gaps: [],
    followups: [],
  };
}
