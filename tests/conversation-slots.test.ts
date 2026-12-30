import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { answerFromPlans, type Plan } from "../lib/answer";
import { answerFor } from "../lib/answer-model";
import { measureAnswer } from "../lib/progress-answer";
import { loadDemo } from "./load-demo";

const dir = mkdtempSync(path.join(tmpdir(), "coopai-slots-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

function plan(text: string, over: Partial<Plan>): Plan {
  return {
    text,
    ask: "count",
    meaning: "any",
    overdue: false,
    olderThanDays: null,
    limit: null,
    sort: "count",
    source: "",
    place: "",
    trade: "",
    company: "",
    project: "",
    groupBy: "",
    missing: "",
    measure: "",
    grain: "",
    turn: "",
    excludeTrade: "",
    ...over,
  };
}

test("computed slots answer finish, another trade, and punch places without dumping the file", async () => {
  const project = await loadDemo();
  const electrical = await answerFor([project], "What is Electrical progress?");
  assert.equal(electrical.lead, "Electrical progress is 86.5% installed vs 100% planned, 19 days behind.");
  assert.equal(electrical.slots?.trade, "Electrical");
  assert.equal(electrical.slots?.measure, "progress");

  const finish = measureAnswer([project], "What is the finish date?", plan("What is the finish date?", { measure: "finish", source: "p6-schedule", trade: "Electrical", turn: "stay" }));
  assert.equal(finish?.lead, "Electrical finishes Jan 21, 2027.");
  assert.equal(finish?.slots?.trade, "Electrical");

  const projectFinish = measureAnswer([project], "What about the entire project?", plan("What about the entire project?", { measure: "finish", source: "p6-schedule", grain: "project", turn: "leave" }));
  assert.equal(projectFinish?.lead, "The project finishes Mar 2, 2027.");

  const another = measureAnswer([project], "Name another trade.", plan("Name another trade.", { measure: "finish", source: "p6-schedule", grain: "one", excludeTrade: "Electrical", turn: "leave" }));
  assert.ok(another?.lead);
  assert.equal(/\bElectrical\b/.test(another?.lead ?? ""), false);
  assert.match(another?.lead ?? "", /finishes/);
  assert.equal((another?.lead ?? "").includes("isn't in the files"), false);
  const answeredTrade = (another?.lead ?? "").match(/^(.+?) finishes /)?.[1] ?? "";
  assert.ok(answeredTrade);
  assert.equal(another?.slots?.trade, answeredTrade);
  assert.equal(answeredTrade.includes("·"), false);
  assert.notEqual(another?.slots?.trade, "Open · Procore RFIs");

  const namedFinish = await answerFor([project], "when does Electrical finish?");
  assert.equal(namedFinish.lead, "Electrical finishes Jan 21, 2027.");
  assert.equal(namedFinish.slots?.trade, "Electrical");
  assert.equal(namedFinish.slots?.measure, "finish");

  const missingTrade = answerFromPlans([project], "Name another trade.", [
    plan("Name another trade.", { ask: "missing", missing: "trade", source: "", measure: "" }),
  ]);
  assert.equal(/trade isn't in the files/i.test(`${missingTrade.lead} ${missingTrade.rest} ${missingTrade.gaps.join(" ")}`), false);
  const missingEnd = answerFromPlans([project], "Tell me another trade and its end date.", [
    plan("Tell me another trade and its end date.", { ask: "missing", missing: "end date", source: "", measure: "" }),
  ]);
  assert.equal(/end date isn't in the files/i.test(`${missingEnd.lead} ${missingEnd.rest} ${missingEnd.gaps.join(" ")}`), false);

  const others = measureAnswer([project], "What are the finish dates for other trades?", plan("What are the finish dates for other trades?", { measure: "finish", source: "p6-schedule", grain: "others", excludeTrade: "Electrical", turn: "leave" }));
  assert.equal(/\bElectrical\b/.test(others?.lead ?? ""), false);
  assert.equal((others?.rank.length ?? 0) > 1, true);
  assert.equal(others?.rank.every((row) => row.label !== "Electrical" && Boolean(row.finish)), true);

  const punch = answerFromPlans([project], "Are there any punch items open at these locations?", [
    plan("Are there any punch items open at these locations?", { ask: "count", meaning: "open", source: "procore-punch", place: "Floor 1", places: ["Floor 1", "Floor 3"], measure: "records", turn: "stay" }),
  ]);
  assert.equal(punch.lead.startsWith("5 "), true);
  assert.match(punch.lead, /Floor 1/);
  assert.match(punch.lead, /Floor 3/);
  const rows = punch.list.length ? punch.list : punch.evidence;
  assert.equal(rows.length, 5);
  assert.equal(rows.some((row) => /spare panel|Panel Room|Zone A2/i.test(`${row.title} ${row.place}`)), false);

  const dump = answerFromPlans([project], "Name another trade.", [
    plan("Name another trade.", { ask: "count", source: "", measure: "" }),
  ]);
  assert.equal(dump.lead.includes("items are in the current file"), false);
  assert.equal(dump.evidence.length, 0);

  const rfis = await answerFor([project], "How many RFIs are open?");
  assert.match(rfis.lead, /^1 RFI is open/);
  assert.equal(rfis.slots?.source, "procore-rfi");
  assert.equal(rfis.slots?.trade ?? "", "");
  assert.notEqual(rfis.slots?.trade, "Open · Procore RFIs");
  assert.equal((rfis.scopes[0] ?? "").includes("Open"), true);
  assert.equal((rfis.slots?.trade ?? "").includes("Procore"), false);
  assert.equal((rfis.slots?.trade ?? "").includes("Open"), false);

  if (!process.env.OPENAI_API_KEY) {
    const blocked = await answerFor([project], "What is the finish date?", [electrical.question], electrical, [{ question: electrical.question, answer: electrical }]);
    assert.equal(blocked.lead, "A model needs to be connected.");
    assert.equal(blocked.lead.includes("The project finishes"), false);
    assert.equal(blocked.lead.includes("items are in the current file"), false);
    const completeFollowUp = await answerFor([project], "How many RFIs are open?", [electrical.question], electrical, [{ question: electrical.question, answer: electrical }]);
    assert.equal(completeFollowUp.lead, "A model needs to be connected.");
    assert.equal(/^1 RFI is open/.test(completeFollowUp.lead), false);
  }
});
