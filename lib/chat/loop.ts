import { plainAnswer, type Answer, type ChatTurn, type ToolArgs, type ToolCall } from "../answer-types";
import { describeProjects } from "../metrics";
import type { Project } from "../types";
import { addName, addResult, addTyped, checkText, describeFailures, emptyFacts, splitParts, type Facts } from "./check";
import { ModelFailure, modelRequest, openAiModel, outputText, replayable, type ChatModel, type ModelItem, type ModelRequest } from "./model";
import { present, summarize } from "./present";
import { systemPrompt } from "./prompt";
import { TOOLS, cleanArgs, runTool, toolError, type Computed } from "./tools";

export const HISTORY_TURNS = 8;
export const MAX_TOOL_CALLS = 12;
export const TURN_TIMEOUT_MS = 60_000;
const MAX_ROUNDS = 10;

export const UNVERIFIED = "Some of this answer couldn't be confirmed from the project files.";
const UNAVAILABLE = "That answer didn't come back. Try again in a moment.";

export type ChatOptions = { model?: ChatModel; timeoutMs?: number; maxToolCalls?: number; log?: (line: string) => void };

type Done = { call: ToolCall; computed?: Computed };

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
function replay(projects: Project[], history: ChatTurn[], facts: Facts) {
  const items: ModelItem[] = [];
  let latest: Done[] = [];
  history.forEach((turn, t) => {
    items.push({ role: "user", content: turn.question });
    addTyped(facts, turn.question);
    const done: Done[] = [];
    const outputs: ModelItem[] = [];
    storedCalls(turn.answer).forEach((stored, i) => {
      const args = cleanArgs(stored.args)!;
      const run = runTool(projects, stored.name, args, facts);
      addResult(facts, run.output);
      done.push({ call: { name: stored.name, args, result: run.output }, computed: run.computed });
      const id = `call_h${t}_${i}`;
      items.push({ type: "function_call", call_id: id, name: stored.name, arguments: JSON.stringify(args) });
      outputs.push({ type: "function_call_output", call_id: id, output: JSON.stringify(run.output) });
    });
    items.push(...outputs);
    if (done.some((d) => d.computed)) latest = done;
    const text = earlierText(turn.answer);
    if (text) items.push({ role: "assistant", content: text, phase: "final_answer" });
  });
  return { items, latest };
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

  const facts = seedFacts(projects);
  const unaided = seedFacts(projects);
  const recent = (Array.isArray(history) ? history : [])
    .filter((turn) => turn && typeof turn.question === "string" && turn.question && turn.answer && typeof turn.answer === "object")
    .slice(-HISTORY_TURNS);
  const { items: input, latest } = replay(projects, recent, facts);
  addTyped(facts, question);
  for (const turn of recent) addTyped(unaided, turn.question);
  addTyped(unaided, question);
  input.push({ role: "user", content: question });
  const instructions = systemPrompt(projects);
  const done: Done[] = [];

  const finish = (text: string, gaps: string[] = []) => {
    let used = done;
    const reused = !done.some((d) => d.computed) && latest.length > 0 && checkText(text, unaided).length > 0;
    if (reused) used = [...latest, ...done];
    const answer = present(question, text, used.flatMap((d) => (d.computed ? [d.computed] : [])), gaps);
    // Results are recomputed on later turns, so only the outcome is kept.
    if (used.length) answer.calls = used.map(({ call }) => ({ ...call, result: { ok: call.result.ok === true } }));
    return answer;
  };

  const verifiedOnly = (draft: string) => {
    const kept = splitParts(draft).filter((part) => checkText(part, facts).length === 0);
    if (kept.length) return finish(kept.join("\n"), [UNVERIFIED]);
    const computed = done.flatMap((d) => (d.computed ? [d.computed] : []));
    if (computed.length) return finish(computed.map(summarize).join("\n"), [UNVERIFIED]);
    return plainAnswer(question, UNVERIFIED);
  };

  let draft = "";
  let retried = false;
  try {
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
            const run = runTool(projects, name, args, facts);
            result = run.output;
            addResult(facts, result);
            done.push({ call: { name, args: (cleanArgs(args) ?? {}) as ToolArgs, result }, computed: run.computed });
          }
          input.push({ type: "function_call_output", call_id: item.call_id, output: JSON.stringify(result) });
        }
        continue;
      }

      const text = outputText(output);
      const failures = checkText(text, facts);
      if (text && failures.length === 0) return finish(text);
      const reason = text ? `These are not in any tool result: ${describeFailures(failures)}.` : "The answer was empty.";
      log(`answer check failed${retried ? " after retry" : ""}: ${reason}`);
      if (text) draft = text;
      if (retried) return verifiedOnly(draft);
      retried = true;
      input.push({
        role: "developer",
        content: `Your last answer failed verification. ${reason} Rewrite the full answer using only figures, dates, and record IDs from tool results. Call a tool if you need another value.`,
      });
    }
    log("round limit reached");
    return verifiedOnly(draft);
  } catch (err) {
    const kind = err instanceof ModelFailure ? err.kind : "error";
    log(`model ${kind} after ${Date.now() - started}ms: ${err instanceof Error ? err.message : String(err)}`);
    if (kind === "no-key") return plainAnswer(question, "A model needs to be connected.");
    if (draft || done.some((d) => d.computed)) return verifiedOnly(draft);
    return plainAnswer(question, UNAVAILABLE);
  } finally {
    clearTimeout(timer);
  }
}
