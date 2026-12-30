import type { ToolSchema } from "./tools";

export const CHAT_MODEL = "gpt-6.1-terra";

export type ModelItem = {
  type?: string;
  role?: string;
  content?: string | { type: string; text?: string; refusal?: string }[];
  phase?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
  output?: string;
  [key: string]: unknown;
};

export type ModelRequest = {
  model: string;
  instructions: string;
  input: ModelItem[];
  tools: ToolSchema[];
  tool_choice: "auto" | "none";
  store: false;
  reasoning: { effort: "low" };
};

export type ModelResponse = { output: ModelItem[]; status?: string; incomplete_details?: { reason?: string } | null };

export type ChatModel = (request: ModelRequest, signal: AbortSignal) => Promise<ModelResponse>;

export class ModelFailure extends Error {
  constructor(readonly kind: "no-key" | "http" | "timeout" | "network" | "bad-response", message: string) {
    super(message);
  }
}

export function modelRequest(instructions: string, input: ModelItem[], tools: ToolSchema[], allowTools: boolean): ModelRequest {
  return { model: CHAT_MODEL, instructions, input, tools, tool_choice: allowTools ? "auto" : "none", store: false, reasoning: { effort: "low" } };
}

/** Output items go back as input unchanged, minus the output-only creator field. */
export function replayable(item: ModelItem): ModelItem {
  const { created_by: _createdBy, ...rest } = item;
  return rest;
}

export function outputText(items: ModelItem[]) {
  const messages = items.filter((item) => item.type === "message");
  const finals = messages.filter((item) => item.phase !== "commentary");
  return (finals.length ? finals : messages)
    .flatMap((item) => (typeof item.content === "string" ? [item.content] : (item.content ?? []).map((part) => part.text ?? part.refusal ?? "")))
    .join("\n")
    .trim();
}

export function openAiModel(fetcher: typeof fetch = (...args) => fetch(...args)): ChatModel {
  return async (request, signal) => {
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new ModelFailure("no-key", "OPENAI_API_KEY is not set");
    let response: Response;
    let body: string;
    try {
      response = await fetcher("https://api.openai.com/v1/responses", {
        method: "POST",
        signal,
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      body = await response.text();
    } catch (err) {
      if (signal.aborted) throw new ModelFailure("timeout", "model call timed out");
      throw new ModelFailure("network", err instanceof Error ? err.message : "network error");
    }
    let parsed: (ModelResponse & { error?: { type?: string; code?: string; param?: string; message?: string } }) | null = null;
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = null;
    }
    if (!response.ok) {
      const e = parsed?.error ?? {};
      // Auth errors can echo part of the key, so only the codes are kept for those.
      const detail = response.status === 401 || response.status === 403 ? "" : (e.message ?? "").split(key).join("[hidden]").slice(0, 300);
      throw new ModelFailure("http", `HTTP ${response.status} ${[e.type, e.code, e.param, detail].filter(Boolean).join(" ")}`.trim());
    }
    if (!parsed || !Array.isArray(parsed.output)) throw new ModelFailure("bad-response", "response had no output list");
    if (parsed.status === "failed") throw new ModelFailure("bad-response", `response failed ${parsed.error?.code ?? ""}`.trim());
    return parsed;
  };
}
