import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Answer, ChatTurn } from "../lib/answer-types";
import { UNVERIFIED, answerChat } from "../lib/chat/loop";
import { asksForRanking, takeUsed } from "../lib/chat/rules";
import { runTool } from "../lib/chat/tools";
import { queryRecords, querySchedule } from "../lib/metrics";
import type { Project } from "../lib/types";
import { loadDemo } from "./load-demo";
import { call, mockModel, say, type Result } from "./mock-model";

process.env.COOPAI_STORE = path.join(mkdtempSync(path.join(tmpdir(), "coopai-rules-")), "store.json");

const punch = { sources: ["procore-punch"], status: "open" };
const all = ["procore-punch", "procore-rfi", "acc-issues"];
const text = (a: Answer) => `${a.lead} ${a.rest}`;
const run = (p: Project, name: string, args: unknown): Result => runTool([p], name, args).output;
const nudge = (m: ReturnType<typeof mockModel>) => String(m.requests.find((r) => r.input.at(-1)?.role === "developer")?.input.at(-1)?.content ?? "");

test("filtered counts report rows missing that value, and the answer mentions them", async () => {
  const p = await loadDemo();
  const args = { ...punch, trades: ["Mechanical"] };
  const r = queryRecords([p], args as never);
  assert.ok(r.ok);
  assert.equal(r.total, 0);
  assert.deepEqual(r.missingValues, [{ field: "trade", count: 7, outOf: 9 }]);
  const s = querySchedule([p], { places: ["Hall A"] });
  assert.ok(s.ok && (s.missingValues ?? []).every((m) => m.field === "place" && m.count <= m.outOf));

  const answer = await answerChat([p], "Open mechanical punch?", [], mockModel(call("query_records", args), say("There are 0 open Mechanical punch items.")));
  assert.match(text(answer), /7 of 9 otherwise matching punch items have no trade recorded/);
  const said = "0 open Mechanical punch items, though 7 of the 9 open items have no trade.";
  assert.equal(text(await answerChat([p], "Open mechanical punch?", [], mockModel(call("query_records", args), say(said)))).trim(), said);
});

test("evidence comes only from the results the model names", async () => {
  const p = await loadDemo();
  const first = await answerChat([p], "Open punch?", [], mockModel(call("query_records", punch), say("9 punch items are open.")));
  assert.equal(first.evidence.length, 9);
  const history: ChatTurn[] = [{ question: "Open punch?", answer: first }];

  const finish = await answerChat([p], "When does the project finish?", history, mockModel(call("query_schedule"), say("It finishes Mar 2, 2027.\nUses: r2")));
  assert.equal(finish.evidence.length, 0);
  assert.deepEqual(finish.sources, [{ name: "Primavera P6", asOf: "Dec 6, 2026", color: "#9A9A96" }]);

  const outside = await answerChat([p], "What's the weather?", history, mockModel(say("That isn't in the project files.\nUses: none")));
  assert.deepEqual(outside.sources, []);
  assert.equal(outside.sourceLine, "");
  assert.equal(outside.calls, undefined);

  const again = await answerChat([p], "Are you sure?", history, mockModel(say("Yes, 9 are open."), say("Yes, 9 are open.\nUses: r1")));
  assert.equal(again.evidence.length, 9);

  const ranked = await answerChat([p], "Punch by holder?", [], mockModel(
    { call: [["query_records", { ...punch, groupBy: "ball" }], ["query_progress", { groupBy: "trade" }]] },
    say("Here is open punch by holder.\nUses: r1"),
  ));
  assert.equal(ranked.cardTitle, "Punch items by next action");
  assert.deepEqual(ranked.sources, [{ name: "Procore punch", asOf: "Nov 30, 2026", color: "#F2A36B" }]);
  assert.equal(ranked.calls?.length, 1);

  const unnamed = await answerChat([p], "q", [], mockModel({ call: [["query_records", punch], ["query_schedule", {}]] }, say("9 open."), say("9 open.")));
  assert.deepEqual(unnamed.gaps, [UNVERIFIED]);

  assert.deepEqual(takeUsed("Fine. [Uses: r2, r1]"), { text: "Fine.", ids: ["r2", "r1"] });
  assert.deepEqual(takeUsed("Fine.\n**Uses:** `r2` and `r1`.").ids, ["r2", "r1"]);
  assert.equal(takeUsed("Uses: concrete and steel").ids, null);
});

test("each used source keeps its own name and one as-of date", async () => {
  const p = await loadDemo();
  const answer = await answerChat([p], "Punch and finish?", [], mockModel(
    { call: [["query_records", punch], ["query_schedule", {}]] },
    say("9 punch items are open and the project finishes Mar 2, 2027.\nUses: r1, r2"),
  ));
  assert.deepEqual(answer.sources, [
    { name: "Procore punch", asOf: "Nov 30, 2026", color: "#F2A36B" },
    { name: "Primavera P6", asOf: "Dec 6, 2026", color: "#9A9A96" },
  ]);
  assert.equal(answer.sourceLine, "");
  assert.equal(answer.asOf, "Each row uses its own export date");
});

test("related names in another source are offered and disclosed", async () => {
  const p = await loadDemo();
  const miss = run(p, "query_progress", { trades: ["Mechanical"] });
  assert.ok(miss.notInThisSource[0].relatedNames.includes("Mechanical Pipe"));
  assert.ok(miss.notInThisSource[0].relatedNames.includes("Mechanical Duct"));
  assert.equal(run(p, "describe_projects", {}).namesBySource["doxel-progress"].trades.includes("Mechanical"), false);
  const answer = await answerChat([p], "How far along is Mechanical?", [], mockModel(
    call("query_progress", { trades: ["Mechanical"] }),
    call("query_progress", { trades: ["Mechanical Pipe", "Mechanical Duct"], groupBy: "trade" }),
    say("Here is the mechanical progress."),
  ));
  assert.match(text(answer), /Mechanical Pipe, Mechanical Duct/);
});

test("a follow-up that swaps the subject keeps the earlier scope", async () => {
  const p = await loadDemo();
  const first = await answerChat([p], "Open electrical punch?", [], mockModel(call("query_records", { ...punch, trades: ["Electrical"] }), say("2 are open.")));
  const mock = mockModel(
    call("query_records", { sources: ["procore-punch"], trades: ["Lighting"] }),
    say("0 punch items."),
    call("query_records", { ...punch, trades: ["Lighting"] }),
    say("0 open Lighting punch items.\nUses: r3"),
  );
  const next = await answerChat([p], "What about Lighting?", [{ question: "Open electrical punch?", answer: first }], mock);
  assert.match(nudge(mock), /keep the earlier scope/);
  assert.equal(next.calls?.[0]?.args.status, "open");
});

test("rankings come from one complete ranking", async () => {
  const p = await loadDemo();
  const split = all.map((s) => ["query_records", { sources: [s], overdue: true, groupBy: "ball", limit: 1 }] as [string, Record<string, unknown>]);
  const mock = mockModel(
    { call: split },
    say("Northline Mechanical has the most overdue items.\nUses: r1, r2, r3"),
    call("query_records", { sources: all, overdue: true, groupBy: "ball", limit: 1 }),
    say((r) => `${r[3].ranking.leaders[0]} has the most overdue items with ${r[3].groups[0].count}.\nUses: r4`),
  );
  const answer = await answerChat([p], "Which company has the most overdue items?", [], mock);
  assert.match(nudge(mock), /separate rankings/);
  assert.equal(answer.lead, "Voltex Electric has the most overdue items with 8.");

  const guessed = await answerChat([p], "Who has the most overdue issues?", [], mockModel(call("query_records", { sources: ["acc-issues"], overdue: true }), say("Redline Fire Protection."), say("Redline Fire Protection.")));
  assert.equal(guessed.lead, UNVERIFIED);

  const s = querySchedule([p], { groupBy: "trade", sort: "count" });
  assert.ok(s.ok && s.groups[0]!.count >= s.groups[1]!.count && s.ranking?.considered === s.groups.length);
  assert.equal(asksForRanking("Items open at least 5 days"), false);
  assert.equal(asksForRanking("How many items are open on the top floor?"), false);
});

test("the holder can stand in for a blank company and the answer says so", async () => {
  const p = await loadDemo();
  const args = { sources: all, overdue: true, groupBy: "company" };
  const strict = queryRecords([p], args as never);
  assert.ok(strict.ok && strict.groups.length === 0 && strict.holderAvailable === 27);
  const answer = await answerChat([p], "Overdue items by company?", [], mockModel(call("query_records", args), say("Voltex Electric leads with 8.")));
  assert.match(answer.rest, /whoever holds the item/);
  assert.equal(answer.calls?.[0]?.args.holderForCompany, true);
  assert.equal(run(p, "query_records", { sources: all, overdue: true, companies: ["Voltex Electric"] }).total, 8);
});

test("inconsistent source dates are still flagged", async () => {
  const p = structuredClone(await loadDemo());
  const schedule = p.datasets.find((d) => d.preset === "p6-schedule")!.versions[0]!;
  const row = schedule.records.find((r) => r.key)!;
  row.start = "2027-05-01";
  row.finish = "2027-04-01";
  const answer = await answerChat([p], "When is that activity?", [], mockModel(call("query_schedule", { keys: [row.key] }), say("It runs from May 1, 2027 to Apr 1, 2027.")));
  assert.match(text(answer), /inconsistent/);
});
