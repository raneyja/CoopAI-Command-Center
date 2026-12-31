import { plainAnswer, type Answer } from "../answer-types";
import { allowModelCall } from "../model-limit";
import { currentRows, inviteOnly, listProjects, loadHistory, portfolioDashboards, projectDashboards, projectFor, readChat, subscriptionLock, writeTurn } from "../store";
import type { Viewer } from "../viewer";
import { dashboardAnswer } from "./dashboard";
import { answerChat } from "./loop";

export type Turn = { question: string; answer: Answer; image?: string };
export type ChatReply = { ok: true; chatId: string; answer: Answer; image?: string } | { ok: false };

const UNREAD = "The image is attached and cannot be read yet.";
const text = (value: unknown) => (typeof value === "string" ? value : "");

async function scopeFor(viewer: Viewer, projectId: string) {
  if (!projectId) return listProjects(viewer.stage, viewer, currentRows);
  const project = await projectFor(viewer.stage, projectId, viewer, currentRows);
  return project ? [project] : [];
}

export async function continueChat(viewer: Viewer, input: Record<string, unknown>): Promise<ChatReply> {
  const projectId = text(input.projectId);
  const asked = text(input.chatId);
  if (await inviteOnly(viewer.stage, viewer)) return { ok: false };
  if (await subscriptionLock(viewer.stage, viewer)) return { ok: false };
  const question = text(input.question).replace(/\r\n/g, "\n").trim().slice(0, 2000);
  const image = cleanImage(text(input.image));
  if (!question && !image) return { ok: false };
  if (!(await allowModelCall(viewer.sub))) return { ok: false };
  const [projects, saved] = await Promise.all([scopeFor(viewer, projectId), asked ? readChat(viewer.stage, viewer, asked) : null]);
  if (projectId && projects.length === 0) return { ok: false };
  const given = (Array.isArray(input.prior) ? input.prior : []).filter((turn): turn is Turn => Boolean(turn) && typeof turn === "object");
  const history = saved && saved.projectId === projectId ? saved.turns : given;
  const answer = question
    ? await answerChat(projects, question, history, { loadHistory: () => loadHistory(viewer.stage, viewer, projects) })
    : plainAnswer("", UNREAD);
  if (image && question) {
    if (!answer.rest) answer.rest = UNREAD;
    else if (!answer.rest.includes(UNREAD)) answer.rest = `${answer.rest} ${UNREAD}`;
  }
  const prior = asked ? [] : given.filter((turn) => (turn.question || turn.image) && turn.answer).slice(-40);
  const chatId = await writeTurn(viewer.stage, viewer, { chatId: asked, projectId, question, answer, image, prior });
  return { ok: true, chatId, answer, image };
}

export async function refreshSavedChart(viewer: Viewer, input: Record<string, unknown>): Promise<ChatReply> {
  const projectId = text(input.projectId);
  const boards = projectId ? await projectDashboards(viewer.stage, viewer, projectId) : await portfolioDashboards(viewer.stage, viewer);
  const board = boards.find((item) => item.id === text(input.dashboardId));
  const chart = board?.charts.find((item) => item.id === text(input.chartId));
  if (!board || !chart) return { ok: false };
  const projects = await scopeFor(viewer, projectId);
  if (projectId && projects.length === 0) return { ok: false };
  const answer = await dashboardAnswer(viewer, projectId, board.id, projects, chart, { loadHistory: () => loadHistory(viewer.stage, viewer, projects) });
  return { ok: true, chatId: "", answer };
}

function cleanImage(value: string) {
  if (!value) return "";
  if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(value)) return "";
  if (value.length > 2_000_000) return "";
  return value;
}
