import { plainAnswer, type Answer } from "../answer-types";
import type { Project, SavedCall, SavedChart } from "../types";
import { MAX_TOOL_CALLS, answerChat, historyLoader, type ChatOptions } from "./loop";
import { present, summarize } from "./present";
import { cleanArgs, runTool, type Computed } from "./tools";

const DATA_TOOLS = ["query_records", "records_by_key", "query_progress", "query_schedule"];

export function cleanSavedCalls(value: unknown): SavedCall[] {
  let raw = value;
  if (typeof raw === "string") {
    if (!raw || raw.length > 20_000) return [];
    try {
      raw = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const calls: SavedCall[] = [];
  for (const item of raw.slice(0, MAX_TOOL_CALLS)) {
    const args = cleanArgs(item?.args);
    if (args && DATA_TOOLS.includes(item?.name)) calls.push({ name: item.name, args });
  }
  return calls;
}

export function hasSavedCalls(chart: SavedChart) {
  return cleanSavedCalls(chart.calls).length > 0;
}

function gapFor(error: unknown) {
  if (error === "needs-reimport") return "Import the schedule again to refresh this chart.";
  if (error === "missing-source") return "The file behind this chart isn't loaded.";
  return "This chart can't be refreshed from the current files.";
}

/** Recomputes a saved chart from its tool calls. Charts saved with only a question go back through the chat. */
export async function refreshChart(projects: Project[], chart: SavedChart, options: ChatOptions = {}): Promise<Answer> {
  const calls = cleanSavedCalls(chart.calls);
  if (!calls.length) return answerChat(projects, chart.question, [], options);
  const computed: Computed[] = [];
  const gaps = new Set<string>();
  const ensure = historyLoader(options.loadHistory);
  for (const call of calls) {
    if (!(await ensure(call.args))) {
      gaps.add(gapFor(""));
      continue;
    }
    const run = runTool(projects, call.name, call.args);
    if (run.computed) computed.push(run.computed);
    else gaps.add(gapFor(run.output.error));
  }
  if (!computed.length) return plainAnswer(chart.question, [...gaps][0]);
  return present(chart.question, computed.map(summarize).join("\n"), computed, [...gaps]);
}
