import { plainAnswer, type Answer, type ChatTurn, type ToolArgs, type ToolCall } from "../answer-types";
import { describeProjects } from "../metrics";
import type { Project } from "../types";
import { addName, addResult, addTyped, checkText, describeFailures, emptyFacts, mergeFacts, splitParts, type Facts } from "./check";
import { ModelFailure, modelRequest, openAiModel, outputText, replayable, type ChatModel, type ModelItem, type ModelRequest } from "./model";
import { present, summarize } from "./present";
import { systemPrompt } from "./prompt";
import { rankingCouldChange, rankingProblem, requiredNotes, swapProblem, takeUsed, withoutUnsettledWinner, type Used } from "./rules";
import { TOOLS, cleanArgs, runTool, toolError, type Computed } from "./tools";

export const HISTORY_TURNS = 8;
export const MAX_TOOL_CALLS = 12;
export const TURN_TIMEOUT_MS = 60_000;
const MAX_ROUNDS = 10;

export const UNVERIFIED = "Some of this answer couldn't be confirmed from the project files.";
const UNAVAILABLE = "That answer didn't come back. Try again in a moment.";

export type ChatOptions = { model?: ChatModel; timeoutMs?: number; maxToolCalls?: number; log?: (line: string) => void; loadHistory?: () => Promise<boolean> };

/** Loads older versions the first time a call needs them. */
export function historyLoader(load?: () => Promise<boolean>) {
  let loading: Promise<boolean> | undefined;
  return async (args: unknown) => {
    if (!load || cleanArgs(args)?.trend !== true) return true;
    loading ??= load();
    return loading;
  };
}

const labelled = (u: Used) => (u.computed || (u.call.name === "calculate" && u.call.result.ok === true) ? { resultId: u.id, ...u.call.result } : u.call.result);

function seedFacts(projects: Project[]): Facts {
  const facts = emptyFacts();
  const d = describeProjects(projects);
  for (const p of d.projects) addName(facts, p.name);
  for (const s of d.sources) {
    addName(facts, s.name);
    addName(facts, s.preset);
    if (s.asOf) facts.dates.add(s.asOf);
  }
  for (const name of [...d.places, ...d.progressPlaces, ...d.trades, ...d.companies, ...d.ball, ...d.categories]) addName(facts, name);
  addName(facts, "P6");
  return facts;
}

function earlierText(answer: Answer) {
  return [answer.lead, answer.rest, answer.callout, ...(answer.gaps ?? [])].filter((t) => typeof t === "string" && t).join("\n");
}

function storedCalls(answer: Answer): ToolCall[] {
  if (!Array.isArray(answer.calls)) return [];
  return answer.calls
    .filter((c) => c && typeof c.name === "string" && TOOLS.some((t) => t.name === c.name) && cleanArgs(c.args))
    .slice(0, MAX_TOOL_CALLS);
}

/** Recomputes earlier calls against the projects in scope, so history never carries unverified figures. */
async function replay(projects: Project[], history: ChatTurn[], facts: Facts, known: Map<string, Used>, nextId: () => string, ensure: (args: unknown) => Promise<boolean>) {
  const items: ModelItem[] = [];
  let previous: Used[] = [];
  for (const [t, turn] of history.entries()) {
    items.push({ role: "user", content: turn.question });
    addTyped(facts, turn.question);
    const done: Used[] = [];
    const outputs: ModelItem[] = [];
    for (const [i, stored] of storedCalls(turn.answer).entries()) {
      const args = cleanArgs(stored.args)!;
      if (!(await ensure(args))) continue;
      const run = runTool(projects, stored.name, args, facts);
      addResult(facts, run.output);
      const u: Used = { id: nextId(), call: { name: stored.name, args: run.args ?? args, result: run.output }, computed: run.computed };
      known.set(u.id, u);
      done.push(u);
      const id = `call_h${t}_${i}`;
      items.push({ type: "function_call", call_id: id, name: stored.name, arguments: JSON.stringify(args) });
      outputs.push({ type: "function_call_output", call_id: id, output: JSON.stringify(labelled(u)) });
    }
    items.push(...outputs);
    if (done.some((d) => d.computed)) previous = done;
    const text = earlierText(turn.answer);
    const ids = done.filter((d) => d.computed).map((d) => d.id);
    if (text) items.push({ role: "assistant", content: ids.length ? `${text}\nUses: ${ids.join(", ")}` : text, phase: "final_answer" });
  }
  return { items, previous };
}

function withDeadline(model: ChatModel, request: ModelRequest, signal: AbortSignal) {
  return new Promise<Awaited<ReturnType<ChatModel>>>((resolve, reject) => {
    const stop = () => reject(new ModelFailure("timeout", "turn time limit reached"));
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    model(request, signal).then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

function parseArgs(raw: string | undefined): unknown {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return null;
  }
}

export async function answerChat(projects: Project[], question: string, history: ChatTurn[] = [], options: ChatOptions = {}): Promise<Answer> {
  const model = options.model ?? openAiModel();
  const log = options.log ?? ((line: string) => console.error(`[chat] ${line}`));
  const cap = options.maxToolCalls ?? MAX_TOOL_CALLS;
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? TURN_TIMEOUT_MS);
  const ensure = historyLoader(options.loadHistory);

  const unaided = seedFacts(projects);
  const recent = (Array.isArray(history) ? history : [])
    .filter((turn) => turn && typeof turn.question === "string" && turn.question && turn.answer && typeof turn.answer === "object")
    .slice(-HISTORY_TURNS);
  for (const turn of recent) addTyped(unaided, turn.question);
  addTyped(unaided, question);
  const facts = mergeFacts(unaided);
  const known = new Map<string, Used>();
  let count = 0;
  const nextId = () => `r${++count}`;
  const done: Used[] = [];

  const factsOf = (used: Used[]) => {
    const scoped = mergeFacts(unaided);
    for (const u of used) addResult(scoped, u.call.result);
    return scoped;
  };

  /** The results an answer relies on: those the model named, or the only one this turn produced. */
  const choose = (text: string, ids: string[] | null): { used: Used[]; problem: string } => {
    const fresh = done.filter((d) => d.computed);
    const extra = done.filter((d) => !d.computed);
    if (ids) {
      const unknown = ids.filter((id) => !known.has(id) || !("resultId" in labelled(known.get(id)!)));
      if (unknown.length) return { used: [], problem: `There is no result ${unknown.join(", ")}.` };
      const named = ids.map((id) => known.get(id)!);
      if (!named.some((d) => d.computed) && named.length) {
        return { used: [], problem: "A calculation needs the results its inputs came from. Name those results too." };
      }
      return { used: [...named, ...extra.filter((d) => !named.includes(d))], problem: "" };
    }
    if (fresh.length === 1) return { used: [fresh[0]!, ...extra], problem: "" };
    if (fresh.length === 0 && checkText(text, factsOf(extra)).length === 0) return { used: extra, problem: "" };
    return { used: [], problem: 'End the answer with a line such as "Uses: r1, r2" naming the resultId of each result it relies on.' };
  };

  const finish = (text: string, used: Used[], gaps: string[] = []) => {
    const spoken = withoutUnsettledWinner(question, text, used);
    const missing = requiredNotes(question, used, [...known.values()]).filter((n) => !n.said(spoken)).map((n) => n.note);
    const full = missing.length ? `${spoken}${spoken.includes("\n") ? "\n" : spoken ? " " : ""}${missing.join(" ")}` : spoken;
    const answer = present(question, full, used.flatMap((d): Computed[] => (d.computed ? [d.computed] : [])), gaps);
    // A ranking table would still put one look-alike name in front while the names are undecided.
    if (rankingCouldChange(question, used)) {
      answer.visual = "none";
      answer.rank = [];
      answer.cardTitle = "";
    }
    // Results are recomputed on later turns, so only the outcome is kept.
    if (used.length) answer.calls = used.map(({ call }) => ({ ...call, result: { ok: call.result.ok === true } }));
    return answer;
  };

  let draft = "";
  let draftUsed: Used[] = [];

  const verifiedOnly = () => {
    const fallback = (draftUsed.some((d) => d.computed) ? draftUsed : done).filter((d) => d.computed);
    if (fallback.length && rankingCouldChange(question, fallback)) return finish("", fallback);
    const scoped = factsOf(draftUsed);
    const kept = rankingProblem(question, draftUsed) ? [] : splitParts(draft).filter((part) => checkText(part, scoped).length === 0);
    if (kept.length) return finish(kept.join("\n"), draftUsed, [UNVERIFIED]);
    if (fallback.length && !rankingProblem(question, fallback)) {
      return finish(fallback.map((d) => summarize(d.computed!)).join("\n"), fallback, [UNVERIFIED]);
    }
    return plainAnswer(question, UNVERIFIED);
  };

  let retried = false;
  let nudged = false;
  try {
    const { items: input, previous } = await replay(projects, recent, facts, known, nextId, ensure);
    input.push({ role: "user", content: question });
    const instructions = systemPrompt(projects);
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const allowTools = done.length < cap && round < MAX_ROUNDS - 2;
      const response = await withDeadline(model, modelRequest(instructions, [...input], TOOLS, allowTools), controller.signal);
      const output = response.output ?? [];
      if (response.status === "incomplete") log(`incomplete response: ${response.incomplete_details?.reason ?? "unknown"}`);
      input.push(...output.map(replayable));
      const calls = output.filter((item) => item.type === "function_call");

      if (calls.length) {
        for (const item of calls) {
          const name = item.name ?? "";
          let result: Record<string, unknown>;
          if (done.length >= cap) {
            log(`tool call limit of ${cap} reached`);
            result = toolError("limit-reached");
          } else {
            const args = parseArgs(item.arguments);
            const run = (await ensure(args)) ? runTool(projects, name, args, facts) : { output: toolError("tool-failed") };
            addResult(facts, run.output);
            const u: Used = { id: nextId(), call: { name, args: (run.args ?? cleanArgs(args) ?? {}) as ToolArgs, result: run.output }, computed: run.computed };
            known.set(u.id, u);
            done.push(u);
            result = labelled(u);
          }
          input.push({ type: "function_call_output", call_id: item.call_id, output: JSON.stringify(result) });
        }
        continue;
      }

      const { text, ids } = takeUsed(outputText(output));
      const { used, problem } = choose(text, ids);
      const failures = checkText(text, factsOf(used));
      const ranking = problem ? "" : rankingProblem(question, used);
      const winner = !problem && !ranking && rankingCouldChange(question, used) && withoutUnsettledWinner(question, text, used) !== text
        ? "Look-alike names could change this ranking. Do not name a winner. Say the names may be the same company or trade, and name the Settings page to decide on."
        : "";
      if (text && !problem && !ranking && !winner && failures.length === 0) {
        const swap = nudged || !allowTools ? "" : swapProblem(question, previous, used);
        if (!swap) return finish(text, used);
        nudged = true;
        draft = text;
        draftUsed = used;
        input.push({ role: "developer", content: `${swap} If the user did ask to change that scope, repeat your answer.` });
        continue;
      }
      const reason = !text
        ? "The answer was empty."
        : problem || ranking || winner || `These are not in the results you named: ${describeFailures(failures)}.`;
      log(`answer check failed${retried ? " after retry" : ""}: ${reason}`);
      if (text) {
        draft = text;
        draftUsed = used;
      }
      if (retried) return verifiedOnly();
      retried = true;
      input.push({
        role: "developer",
        content: `Your last answer failed verification. ${reason} Rewrite the full answer using only figures, dates, and record IDs from the results you name on the final "Uses:" line. Call a tool if you need another value.`,
      });
    }
    log("round limit reached");
    return verifiedOnly();
  } catch (err) {
    const kind = err instanceof ModelFailure ? err.kind : "error";
    log(`model ${kind} after ${Date.now() - started}ms: ${err instanceof Error ? err.message : String(err)}`);
    if (kind === "no-key") return plainAnswer(question, "A model needs to be connected.");
    if (draft || done.some((d) => d.computed)) return verifiedOnly();
    return plainAnswer(question, UNAVAILABLE);
  } finally {
    clearTimeout(timer);
  }
}
