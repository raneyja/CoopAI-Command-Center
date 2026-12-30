import type { ChatModel, ModelItem, ModelRequest } from "../lib/chat/model";

export type Result = any;
export type Step =
  | { call: [string, Record<string, unknown>][] | ((results: Result[], request: ModelRequest) => [string, Record<string, unknown>][]) }
  | { say: string | ((results: Result[], request: ModelRequest) => string) };

export const call = (name: string, args: Record<string, unknown> = {}): Step => ({ call: [[name, args]] });
export const say = (text: string | ((results: Result[], request: ModelRequest) => string)): Step => ({ say: text });

let seq = 0;

/** Plays scripted model steps. Each step sees every tool result in the conversation so far. */
export function mockModel(...steps: Step[]) {
  const requests: ModelRequest[] = [];
  const model: ChatModel = async (request) => {
    requests.push(structuredClone(request));
    const step = steps[requests.length - 1];
    if (!step) throw new Error("mock model ran out of steps");
    const results = request.input.filter((i) => i.type === "function_call_output").map((i) => JSON.parse(i.output!));
    const output: ModelItem[] = [{ type: "reasoning", id: `rs_${++seq}`, summary: [], encrypted_content: "enc" }];
    if ("call" in step) {
      const calls = typeof step.call === "function" ? step.call(results, request) : step.call;
      for (const [name, args] of calls) output.push({ type: "function_call", id: `fc_${++seq}`, call_id: `call_${seq}`, name, arguments: JSON.stringify(args) });
    } else {
      const text = typeof step.say === "function" ? step.say(results, request) : step.say;
      output.push({ type: "message", id: `msg_${++seq}`, role: "assistant", phase: "final_answer", content: [{ type: "output_text", text }] });
    }
    return { output, status: "completed" };
  };
  return { model, requests, log: () => {} };
}

/** Runs one tool call through the chat and echoes its result as the answer text. */
export async function echo(projects: import("../lib/types").Project[], name: string, args: Record<string, unknown> = {}) {
  const { answerChat } = await import("../lib/chat/loop");
  let result: Result;
  const answer = await answerChat(projects, "question", [], mockModel(call(name, args), say((r) => {
    result = r[0];
    return result.ok ? `Result for ${(result.groups ?? result.rows ?? [])[0]?.label ?? "the job"}.` : `Unavailable: ${result.error}.`;
  })));
  return { answer, result };
}
