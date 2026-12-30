import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RecentChats } from "../components/RecentChats";
import { chatHref, railExpandLabel, visibleRailChats, type RailChat } from "../lib/recent-chats";
import type { Answer } from "../lib/answer-types";
import type { Person } from "../lib/types";
import { onCustomer } from "./on-customer";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-chats-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const sam: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };

function answer(question: string): Answer {
  return {
    question,
    lead: "1 item is open.",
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

function chatsNamed(count: number, prefix: string): RailChat[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${index + 1}`,
    title: `${prefix} chat ${index + 1}`,
  }));
}

test("the rail label is Recent chats and the empty state says No chats yet", () => {
  const html = renderToStaticMarkup(createElement(RecentChats, { chats: [], base: "/projects/demo/assistant" }));
  assert.match(html, /Recent chats/);
  assert.match(html, /No chats yet/);
  assert.doesNotMatch(html, /Recent questions/);
  assert.doesNotMatch(html, /No questions yet/);
});

test("10 chats are shown when more exist, and Show more is offered", () => {
  const chats = chatsNamed(12, "Hall");
  assert.equal(visibleRailChats(chats, false).length, 10);
  assert.deepEqual(
    visibleRailChats(chats, false).map((chat) => chat.id),
    chats.slice(0, 10).map((chat) => chat.id),
  );
  assert.equal(railExpandLabel(chats.length, false), "Show more");
  const html = renderToStaticMarkup(createElement(RecentChats, { chats, base: "/projects/demo/assistant" }));
  assert.match(html, /Show more/);
  assert.doesNotMatch(html, /Show less/);
  assert.match(html, /Hall chat 1/);
  assert.match(html, /Hall chat 10/);
  assert.doesNotMatch(html, /Hall chat 11/);
  assert.doesNotMatch(html, /Hall chat 12/);
});

test("Show more reveals the rest, and Show less returns to 10", () => {
  const chats = chatsNamed(12, "Hall");
  assert.equal(visibleRailChats(chats, true).length, 12);
  assert.equal(railExpandLabel(chats.length, true), "Show less");
  assert.equal(visibleRailChats(chats, false).length, 10);
  assert.equal(railExpandLabel(10, false), "");
});

test("a click reopens the saved chat instead of asking the first question again", () => {
  const chats = [{ id: "chat-1", title: "How many punch items are open?" }];
  const html = renderToStaticMarkup(createElement(RecentChats, { chats, base: "/projects/demo/assistant" }));
  assert.match(html, /href="\/projects\/demo\/assistant\?chat=chat-1"/);
  assert.doesNotMatch(html, /\?q=/);
  assert.equal(chatHref("/", "port-1"), "/?chat=port-1");
});

test("project chats stay in that project, and portfolio chats stay on portfolio", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada, sam);
  const first = await store.createProjectRecord("production", {
    name: "Data Center - Demo Project 1",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  const second = await store.createProjectRecord("production", {
    name: "Other job",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (!first.ok || !second.ok) return;

  const projectChat = await store.writeTurn("production", ada, {
    chatId: "",
    projectId: first.id,
    question: "How many punch items are open?",
    answer: answer("How many punch items are open?"),
    prior: [],
  });
  await store.writeTurn("production", ada, {
    chatId: projectChat,
    projectId: first.id,
    question: "Show them",
    answer: answer("Show them"),
    prior: [],
  });
  const otherChat = await store.writeTurn("production", ada, {
    chatId: "",
    projectId: second.id,
    question: "What is open on the other job?",
    answer: answer("What is open on the other job?"),
    prior: [],
  });
  const portfolioChat = await store.writeTurn("production", ada, {
    chatId: "",
    projectId: "",
    question: "Which project has the most open items?",
    answer: answer("Which project has the most open items?"),
    prior: [],
  });
  await store.writeTurn("production", sam, {
    chatId: "",
    projectId: first.id,
    question: "Sam asked this",
    answer: answer("Sam asked this"),
    prior: [],
  });

  const projectRail = await store.listChats("production", ada, first.id);
  const portfolioRail = await store.listChats("production", ada, "");
  assert.deepEqual(
    projectRail.map((chat) => chat.id),
    [projectChat],
  );
  assert.equal(projectRail[0]?.title, "How many punch items are open?");
  assert.equal(
    projectRail.some((chat) => chat.id === otherChat || chat.id === portfolioChat),
    false,
  );
  assert.deepEqual(
    portfolioRail.map((chat) => chat.id),
    [portfolioChat],
  );
  assert.equal(
    portfolioRail.some((chat) => chat.id === projectChat),
    false,
  );
  const reopened = await store.readChat("production", ada, projectChat);
  assert.deepEqual(
    reopened?.turns.map((turn) => turn.question),
    ["How many punch items are open?", "Show them"],
  );
});

test("the store keeps every chat, newest first, and a used chat moves to the top", async () => {
  const store = await import("../lib/store");
  await onCustomer(ada, sam);
  const created = await store.createProjectRecord("production", {
    name: "Many chats",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const ids: string[] = [];
  for (let index = 1; index <= 12; index += 1) {
    ids.push(
      await store.writeTurn("production", ada, {
        chatId: "",
        projectId: created.id,
        question: `Question ${index}`,
        answer: answer(`Question ${index}`),
        prior: [],
      }),
    );
  }
  const listed = await store.listChats("production", ada, created.id);
  assert.equal(listed.length, 12);
  assert.equal(listed[0]?.title, "Question 12");
  assert.equal(listed[11]?.title, "Question 1");
  await store.writeTurn("production", ada, {
    chatId: ids[0],
    projectId: created.id,
    question: "Follow up",
    answer: answer("Follow up"),
    prior: [],
  });
  const moved = await store.listChats("production", ada, created.id);
  assert.equal(moved[0]?.id, ids[0]);
  assert.equal(moved[0]?.title, "Question 1");
  assert.equal(moved.length, 12);
});
