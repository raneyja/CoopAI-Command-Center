import type { Answer } from "../answer-types";
import { allowModelCall, heldAnswer } from "../model-limit";
import { rememberChartCalls } from "../store";
import type { DataStage, Person, Project, SavedChart } from "../types";
import { cleanSavedCalls, hasSavedCalls, refreshChart } from "./charts";
import type { ChatOptions } from "./loop";

export async function dashboardAnswer(
  viewer: Person & { stage: DataStage },
  projectId: string,
  dashboardId: string,
  projects: Project[],
  chart: SavedChart,
  options: ChatOptions = {},
): Promise<Answer> {
  if (hasSavedCalls(chart)) return refreshChart(projects, chart);
  if (!(await allowModelCall(viewer.sub))) return heldAnswer(chart.question);
  const answer = await refreshChart(projects, chart, options);
  const calls = cleanSavedCalls((answer.calls ?? []).filter((call) => call.result.ok === true));
  if (calls.length) await rememberChartCalls(viewer.stage, viewer, projectId, dashboardId, chart.id, calls);
  return answer;
}

/** Answers what can be computed now. Charts that need the model come back empty and refresh afterward. */
export async function dashboardCharts(projects: Project[], charts: SavedChart[], loadHistory: () => Promise<boolean>) {
  return Promise.all(
    charts.map(async (chart) => ({
      id: chart.id,
      title: chart.title,
      answer: hasSavedCalls(chart) ? await refreshChart(projects, chart, { loadHistory }) : null,
    })),
  );
}
