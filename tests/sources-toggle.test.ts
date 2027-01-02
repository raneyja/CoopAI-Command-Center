import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnswerCard, conversationOrder } from "../components/AnswerCard";
import { plainAnswer, sourcesOf, type Answer } from "../lib/answer-types";
import { answerChat } from "../lib/chat/loop";
import { columnsFor } from "../lib/import";
import type { ImportDraft, Person, Project } from "../lib/types";
import { demoAda, loadDemo } from "./load-demo";
import { call, mockModel, say } from "./mock-model";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

process.env.COOPAI_STORE = path.join(mkdtempSync(path.join(tmpdir(), "coopai-sources-")), "store.json");

function draft(rows: string[][], date: string): ImportDraft {
  const headers = ["#", "Title", "Status", "Due Date", "Date Created"];
  return {
    datasetName: "Clinic punch", preset: "procore-punch", fileName: `p_${date || "none"}.csv`, sheetName: "CSV", exportDate: date, dateOrder: "mdy",
    headers, rows, columns: columnsFor(headers, null, "procore-punch"), valuesConfirmed: false, places: [], statuses: [], trades: [], companies: [],
  };
}

async function clinic(name: string, date: string, person: Person = demoAda): Promise<Project> {
  const store = await import("../lib/store");
  await onCustomer(person);
  const created = await store.createProjectRecord("production", { name, structureId: "hall", copyFromId: "", person });
  assert.ok(created.ok);
  if (!created.ok) throw new Error("create");
  assert.equal((await keepOldImport(person, created.id), await store.beginImport("production", person, created.id, draft([["C-1", "Valve", "Work Required", "11/01/2026", "10/01/2026"]], date))).ok, true);
  assert.equal((await store.acceptImport("production", person, created.id)).ok, true);
  return (await store.projectFor("production", created.id, person))!;
}

function markup(answer: Answer, conversation: boolean) {
  return renderToStaticMarkup(createElement(AnswerCard, { answer, base: "/projects/x/assistant", conversation, bare: true }));
}

test("a clinic answer stores the source name and one table date", async () => {
  const project = await clinic("Clinic sources", "2026-11-10");
  const answer = await answerChat([project], "How many punch items are still open?", [], mockModel(
    call("query_records", { sources: ["procore-punch"], status: "open" }),
    say("1 punch item is open."),
  ));
  assert.deepEqual(answer.sources, [{ name: "Clinic punch", asOf: "Nov 10, 2026", color: "#F2A36B" }]);
  assert.equal(answer.sourceLine, "");
  const closed = markup(answer, true);
  assert.match(closed, />Sources</);
  assert.match(closed, /aria-expanded="false"/);
  assert.ok(closed.indexOf("Show 1 record") < closed.indexOf(">Sources<"));
  assert.doesNotMatch(closed, /Clinic punch/);
  assert.doesNotMatch(closed, /source-line/);
  assert.doesNotMatch(closed, /11\/10\/2026/);
  assert.deepEqual(conversationOrder(answer), ["lead", "expand", "source"]);
});

test("a source with no date keeps the name alone", async () => {
  const project = structuredClone(await clinic("Clinic undated", "2026-11-10"));
  project.datasets[0]!.versions[0]!.exportDate = "";
  const answer = await answerChat([project], "Open punch on this clinic job?", [], mockModel(
    call("query_records", { sources: ["procore-punch"], status: "open" }),
    say("1 punch item is open."),
  ));
  assert.equal(answer.sources[0]?.name, "Clinic punch");
  assert.equal(answer.sources[0]?.asOf, "");
});

test("a two-part answer lists only the sources it used, and an outside question lists none", async () => {
  const project = await loadDemo();
  const mixed = await answerChat([project], "Open RFIs, and when does the job finish?", [], mockModel(
    { call: [["query_records", { sources: ["procore-rfi"], status: "open" }], ["query_schedule", {}]] },
    say("Open RFIs are listed and the project finishes Mar 2, 2027.\nUses: r1, r2"),
  ));
  assert.deepEqual(mixed.sources.map((source) => source.name), ["Procore RFIs", "Primavera P6"]);
  assert.equal(mixed.sources.every((source) => source.asOf && !source.asOf.includes("/")), true);
  const outside = await answerChat([project], "Who won the game last night?", [], mockModel(say("That isn't in the project files.\nUses: none")));
  assert.deepEqual(outside.sources, []);
  assert.doesNotMatch(markup(outside, true), />Sources</);
  assert.deepEqual(conversationOrder(outside), ["lead"]);
});

test("saved answers still open sources from the old line, with each date once", () => {
  const saved = { ...plainAnswer("Open items?", "Two files were used."), sourceLine: "Procore RFIs · 11/30/2026 · Nov 30, 2026; ACC issues · Nov 30, 2026" };
  assert.deepEqual(sourcesOf(saved), [
    { name: "Procore RFIs", asOf: "Nov 30, 2026", color: "#9A9A96" },
    { name: "ACC issues", asOf: "Nov 30, 2026", color: "#9A9A96" },
  ]);
  const card = markup(saved, false);
  assert.match(card, />Sources</);
  assert.doesNotMatch(card, /11\/30\/2026/);
});

test("the same Sources toggle is on a dashboard card", async () => {
  const project = await loadDemo();
  const answer = await answerChat([project], "Show open punch items.", [], mockModel(
    call("query_records", { sources: ["procore-punch"], status: "open", show: "table" }),
    say("Here are the open punch items."),
  ));
  assert.equal(answer.visual, "list");
  assert.equal(answer.sources[0]?.name, "Procore punch");
  const card = markup(answer, false);
  assert.match(card, />Sources</);
  assert.match(card, /aria-expanded="false"/);
  assert.ok(card.indexOf("<table") < card.indexOf(">Sources<"));
  assert.deepEqual(conversationOrder(answer), ["lead", "list", "source"]);
});
