"use server";

import type { Answer } from "@/lib/answer";
import { answerFor } from "@/lib/answer-model";
import { allowModelCall } from "@/lib/model-limit";
import { inviteOnly, listProjects, projectFor, readChat, rememberQuestion, subscriptionLock, writeTurn } from "@/lib/store";
import { currentViewer } from "@/lib/viewer";

export type Turn = { question: string; answer: Answer; image?: string };

const UNREAD = "The image is attached and cannot be read yet.";

export async function continueChat(input: {
  projectId: string;
  chatId: string;
  question: string;
  image?: string;
  prior: Turn[];
}): Promise<{ ok: true; chatId: string; answer: Answer; image?: string } | { ok: false }> {
  const viewer = await currentViewer();
  if (!viewer) return { ok: false };
  if (await inviteOnly(viewer.stage, viewer)) return { ok: false };
  if (await subscriptionLock(viewer.stage, viewer)) return { ok: false };
  if (!(await allowModelCall(viewer.sub))) return { ok: false };
  const question = input.question.replace(/\r\n/g, "\n").trim().slice(0, 2000);
  const image = cleanImage(input.image);
  if (!question && !image) return { ok: false };
  const projects = input.projectId ? [await projectFor(viewer.stage, input.projectId, viewer)].filter((item) => item !== null) : await listProjects(viewer.stage, viewer);
  if (input.projectId && projects.length === 0) return { ok: false };
  const saved = input.chatId ? await readChat(viewer.stage, viewer, input.chatId) : null;
  const history = saved && saved.projectId === input.projectId ? saved.turns : input.prior;
  const recent = history.filter((turn) => turn.question && turn.answer).slice(-8);
  const earlier = recent.map((turn) => turn.question);
  const last = [...recent].reverse().find((turn) => turn.answer)?.answer;
  const answer = question ? await answerFor(projects, question, earlier, last, recent) : unreadAnswer("");
  if (image && question) {
    if (!answer.rest) answer.rest = UNREAD;
    else if (!answer.rest.includes(UNREAD)) answer.rest = `${answer.rest} ${UNREAD}`;
  }
  const prior = input.chatId ? [] : input.prior.filter((turn) => (turn.question || turn.image) && turn.answer).slice(-40);
  const chatId = await writeTurn(viewer.stage, viewer, { chatId: input.chatId, projectId: input.projectId, question, answer, image, prior });
  if (question) await rememberQuestion(viewer.stage, viewer, input.projectId, question);
  return { ok: true, chatId, answer, image };
}

function cleanImage(value: string | undefined) {
  if (!value) return "";
  if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(value)) return "";
  if (value.length > 2_000_000) return "";
  return value;
}

function unreadAnswer(question: string): Answer {
  return {
    question,
    lead: UNREAD,
    rest: "",
    scopes: [],
    asOf: "",
    sourceLine: "",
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
