"use server";

import type { Answer } from "@/lib/answer";
import { answerFor } from "@/lib/answer-model";
import { listProjects, projectFor, readChat, rememberQuestion, writeTurn } from "@/lib/store";
import { currentViewer } from "@/lib/viewer";

export type Turn = { question: string; answer: Answer };

export async function continueChat(input: {
  projectId: string;
  chatId: string;
  question: string;
  prior: Turn[];
}): Promise<{ ok: true; chatId: string; answer: Answer } | { ok: false }> {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false };
  const question = input.question.replace(/\r\n/g, "\n").trim().slice(0, 240);
  if (!question) return { ok: false };
  const projects = input.projectId ? [await projectFor(viewer.stage, input.projectId, viewer)].filter((item) => item !== null) : await listProjects(viewer.stage, viewer);
  if (input.projectId && projects.length === 0) return { ok: false };
  const saved = input.chatId ? await readChat(viewer.stage, viewer, input.chatId) : null;
  const history = saved && saved.projectId === input.projectId ? saved.turns : input.prior;
  const earlier = history.filter((turn) => turn.question).map((turn) => turn.question).slice(-40);
  const answer = await answerFor(projects, question, earlier);
  const prior = input.chatId ? [] : input.prior.filter((turn) => turn.question && turn.answer).slice(-40);
  const chatId = await writeTurn(viewer.stage, viewer, { chatId: input.chatId, projectId: input.projectId, question, answer, prior });
  await rememberQuestion(viewer.stage, viewer, input.projectId, question);
  return { ok: true, chatId, answer };
}
