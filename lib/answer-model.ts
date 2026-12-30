import { answerFromPlans, followUpAnswer, holdsEarlier, isListFollowUp, namesNewScope, ordinaryWord, plansFromQuestion, scopeNames, slotsFromPlan, usesLocalAnswer, withSlots, type Answer, type AnswerSlots, type Plan, type PlanAsk, type PlanGrain, type PlanMeasure, type PlanTurn } from "./answer";
import { lastRealAnswer, lastRealSlots, namedPlaces, namedTrade, realCompany, realPlace, realProject, realTrade, recentChat, unmatchedPlace, type ChatTurn } from "./chat-context";
import { asksFinish, asksProgress, clauseKind, measureAnswer, splitClauses } from "./progress-answer";
import type { Meaning, Project } from "./types";
import { PRESET_IDS } from "./types";

export const PLAN_PROMPT = `Read the question and the recent chat. Return JSON with a parts array. Each part has text, ask (list, count, group, trend, missing, clarify, or outside), meaning (open, closed, draft, unknown, or any), overdue (true or false), olderThanDays (a number or null), limit (a number or null), sort (count, oldest, or overdue), source (procore-rfi, procore-punch, acc-issues, cxalloy-issues, doxel-progress, p6-schedule, issues, or empty), place, trade, company, project, groupBy (place, trade, company, project, source, or empty), missing (a short name when ask is missing, otherwise empty), measure (progress, finish, critical, records, or empty), grain (trade, place, category, project, one, others, or empty), turn (stay, leave, return, or fresh), and excludeTrade.

The last 8 turns of this chat are enough. A new chat starts clean. Use the recent questions and the recent answers on every turn, including a question that leaves the last subject or starts a new one.

Name the slots: measure, source, status, place, trade, company, project, grain, and whether the question stays, leaves, returns, or starts fresh. Fill a missing slot from the last real answer only when this question stays on that subject. When the question leaves, drop the slots it replaced and keep the measure unless the question names a new measure. When the question returns to an earlier trade, place, or source, use that earlier subject.

"Another trade," "a different trade," and "other trades" mean a trade other than the one just answered. Put that earlier trade in excludeTrade. "Name another trade" uses grain one. "Other trades" uses grain others. "End date," "finish," "when do they finish," "when does a trade finish," and "finish date" are the scheduled finish. Ordinary words are conversation, not a missing place, trade, or file name. That includes trade, trades, another, other, end date, finish, finish date, should, these, those, that, and closed ones.

A question keeps a place, trade, company, or project when the question names it. A two-part question gives each part only the filters that part asked for. A missing part does not narrow another part. A part sets meaning to open, closed, or draft only when that part asks about that status. Words that ask for what is still open ask for open. Leave meaning as any when the part does not ask about a status.

A part that asks how many punch items, RFIs, or issues uses count. A part that asks to see the records uses list. A progress vs plan question uses source doxel-progress and measure progress, including ranking, comparison, breakdown, behind or ahead, and how many days behind. Trade, area, floor, hall, level, zone, building, category, and project in a progress ranking are the thing to compare, not a missing name. How many days behind is progress. How many punch items is a punch count. Schedule activities are not punch items, RFIs, issues, or a general open-item count, unless the part asks about the schedule. A part with no data source here uses missing. A finish-date question and a critical-path question come from the accepted Primavera P6 schedule. When no schedule is accepted, those parts say the schedule is not in the files. Company ranking, change over time, and who is holding the job up have no data here.

A question that names trades, places, floors, areas, or categories keeps that grain. A named status replaces the last status. Keep the last status only when the new question does not name one. Two places named as one path mean both, including places under them. Two sibling places from the last answer still mean either of those places. A place the project does not have is not here. A place name matches that place and the places under it. A finish-date question that names a trade uses that trade. A finish-date question for other trades uses each other trade and that trade's latest scheduled finish.

If the question is truly unclear, use ask clarify and write one short clarifying question in missing. Do not guess. If the question is outside the project files, including weather, news, or other general questions, use ask outside.

Plan each question from the files accepted at that moment. A file still in import is not used. Show them lists the last real records, even when the sentence on screen is a gap. After a count, it lists those same records with the earlier count sentence at the top. After a ranking, a list, a chart, or a two-part answer, it keeps that ranking, list, chart, records, sentences, and source line. Are you sure keeps the last answer on screen.`;

export const WRITE_PROMPT = `Write the answer from the tool results only. Return JSON with lead, rest, callout, and gaps. lead is the finding first. rest is one or two more sentences that read those same figures, or empty. gaps is one plain sentence for each part that has no data. An empty list in the results is not a gap. callout names one record from the results only when the table does not already show that title, or is empty. Every number must appear in the results. Do not invent a number, a date, a trade, or a next step. Do not use these words: catalog, lookup, partial, register, field, publication, not established.`;

export async function answerFor(projects: Project[], question: string, earlier: string[] = [], last?: Answer, recent: ChatTurn[] = []): Promise<Answer> {
  const turns = recentChat(recent, earlier, last);
  const prior = turns.map((turn) => turn.question);
  const previous = last ?? turns.at(-1)?.answer;
  if (prior.length > 0 && holdsEarlier(question, prior[prior.length - 1], scopeNames(projects))) {
    if (previous) return withKeptSlots({ ...previous, question }, previous);
    const kept = await answerFor(projects, prior[prior.length - 1], prior.slice(0, -1));
    return withKeptSlots({ ...kept, question }, kept);
  }
  if (prior.length > 0 && isListFollowUp(question) && !namesNewScope(question)) {
    const kept = lastRealAnswer(turns) ?? previous ?? (await answerFor(projects, prior[prior.length - 1], prior.slice(0, -1)));
    const listed = followUpAnswer(projects, question, kept);
    if (listed) return withoutRepeatedTitle(withKeptSlots(listed, kept));
  }
  const missingPlace = unmatchedPlace(question, projects);
  if (missingPlace) {
    return withoutRepeatedTitle(keepSubject(quiet(question), `${missingPlace} is not here.`, lastRealSlots(turns) ?? previous?.slots));
  }
  if (turns.length === 0 && firstComplete(question, projects)) {
    const local = computeOwn(projects, question);
    if (local.lead || local.gaps.length) return withoutRepeatedTitle(attachSlots(local, projects, question));
  }
  if (!process.env.OPENAI_API_KEY) {
    return { ...quiet(question), lead: "A model needs to be connected." };
  }
  const planned = await modelPlans(question, notes(projects), turns, lastRealSlots(turns));
  if (!planned) {
    return { ...quiet(question), lead: "That question did not come back in a form that can be checked." };
  }
  const checked = planned.map((plan) => checkPlan(projects, plan, lastRealSlots(turns)));
  if (checked.some((plan) => plan.ask === "clarify")) {
    const ask = checked.find((plan) => plan.ask === "clarify");
    return withoutRepeatedTitle(keepSubject(quiet(question), ask?.missing || "Which trade, place, or file should I use?", lastRealSlots(turns)));
  }
  if (checked.some((plan) => plan.ask === "outside")) {
    return withoutRepeatedTitle(keepSubject(quiet(question), "That is not in the project files.", lastRealSlots(turns)));
  }
  const unknownPlace = checked.map((plan) => plan.place).find((place) => place && !ordinaryWord(place) && !realPlace(place, projects) && !namedPlaces(place, projects).length);
  if (unknownPlace) {
    return withoutRepeatedTitle(keepSubject(quiet(question), `${unknownPlace} is not here.`, lastRealSlots(turns)));
  }
  if (checked.every((plan) => !plan.source && plan.measure !== "progress" && plan.measure !== "finish" && plan.measure !== "critical" && plan.ask !== "missing")) {
    return { ...quiet(question), lead: "That question did not come back in a form that can be checked." };
  }
  const measured = checked.length === 1 ? measureAnswer(projects, question, checked[0]) : null;
  const local = measured ?? answerFromPlans(projects, question, checked);
  if (!local.lead && !local.gaps.length) {
    return { ...quiet(question), lead: "That question did not come back in a form that can be checked." };
  }
  return withoutRepeatedTitle(attachSlots(local, projects, question, checked[0]));
}

function firstComplete(question: string, projects: Project[]) {
  const asked = question.replace(/\s+/g, " ").trim();
  if (!asked) return false;
  const clauses = splitClauses(asked);
  if (clauses.length > 1) return clauses.every((clause) => clauseNamesSourceAndMeasure(clause, projects));
  return clauseNamesSourceAndMeasure(asked, projects);
}

function clauseNamesSourceAndMeasure(clause: string, projects: Project[]) {
  if (plansFromQuestion(clause).length) return true;
  if (asksProgress(clause) && (namedTrade(clause, projects) || /\b(trades?|floors?|places?|areas?|categories|furthest|behind|ahead)\b/.test(folded(clause)))) return true;
  const kind = clauseKind(clause);
  if (kind === "critical" || kind === "risk" || kind === "finish" || asksFinish(clause)) return true;
  return false;
}

function computeOwn(projects: Project[], question: string) {
  if (splitClauses(question).length > 1 || usesLocalAnswer(question)) {
    const local = answerFromPlans(projects, question, []);
    if (local.lead || local.gaps.length) return local;
  }
  const planned = plansFromQuestion(question);
  if (planned.length) return answerFromPlans(projects, question, planned);
  return answerFromPlans(projects, question, []);
}

function checkPlan(projects: Project[], plan: Plan, prior: AnswerSlots | null): Plan {
  const next = { ...plan, places: [...(plan.places ?? [])] };
  if (next.trade) {
    const trade = realTrade(next.trade, projects);
    next.trade = trade;
  }
  if (next.excludeTrade) next.excludeTrade = realTrade(next.excludeTrade, projects) || next.excludeTrade;
  if (next.place) {
    const place = realPlace(next.place, projects);
    if (place) next.place = place;
  }
  if (next.places?.length) next.places = next.places.map((place) => realPlace(place, projects) || place);
  if (next.company) next.company = realCompany(next.company, projects);
  if (next.project) next.project = realProject(next.project, projects);
  if (next.measure === "progress" && !next.source) next.source = "doxel-progress";
  if ((next.measure === "finish" || next.measure === "critical") && !next.source) next.source = "p6-schedule";
  if (next.measure === "records" && !next.source && prior?.source) next.source = prior.source as Plan["source"];
  if ((next.grain === "one" || next.grain === "others") && !next.excludeTrade && prior?.trade) next.excludeTrade = prior.trade;
  if ((next.turn === "leave" || next.turn === "fresh") && next.grain === "project") {
    next.trade = "";
    next.place = "";
    next.places = [];
  }
  if (next.turn === "stay" && prior) {
    if (!next.trade && prior.trade && next.grain !== "one" && next.grain !== "others") next.trade = prior.trade;
    if (!next.place && prior.place) {
      next.place = prior.place.split(" · ")[0] ?? prior.place;
      next.places = prior.place.split(" · ").filter(Boolean);
    }
    if (!next.source && prior.source) next.source = prior.source as Plan["source"];
    if (next.meaning === "any" && (prior.status === "open" || prior.status === "closed" || prior.status === "draft")) next.meaning = prior.status;
    if (!next.measure && prior.measure) next.measure = prior.measure as PlanMeasure;
  }
  if (next.ask === "missing" && ordinaryWord(next.missing)) {
    next.missing = "";
    if (next.measure === "progress" || next.measure === "finish" || next.measure === "critical" || next.measure === "records" || next.source) {
      next.ask = next.ask === "missing" ? "count" : next.ask;
    }
  }
  if (ordinaryWord(next.trade)) next.trade = "";
  if (ordinaryWord(next.place)) next.place = "";
  return next;
}

function attachSlots(answer: Answer, projects: Project[], question: string, plan?: Plan): Answer {
  const current = answer.slots;
  if (current && (current.measure || current.source || current.trade)) {
    const trade = realTrade(current.trade, projects) || answeredTrade(answer, projects, question, plan);
    return trade !== current.trade ? withSlots(answer, { ...current, trade }) : answer;
  }
  if (plan) {
    const slots = slotsFromPlan(plan, answer);
    return withSlots(answer, { ...slots, trade: slots.trade || answeredTrade(answer, projects, question, plan) });
  }
  const trade = answeredTrade(answer, projects, question, plan);
  const places = namedPlaces(question, projects);
  const rankedPlaces = /place|floor|location/i.test(answer.cardTitle) ? answer.rank.map((row) => row.label).filter(Boolean) : [];
  const kind = clauseKind(question);
  const source = planSource(question, answer);
  const measure = kind === "progress" ? "progress" : kind === "finish" ? "finish" : kind === "critical" || kind === "risk" ? "critical" : source ? "records" : "";
  return withSlots(answer, {
    measure,
    source,
    status: /\bclosed\b/i.test(question) && !/\bopen\b/i.test(question) ? "closed" : /\bopen\b/i.test(question) ? "open" : "",
    place: (places.length ? places : rankedPlaces).join(" · "),
    trade,
    records: [...answer.list, ...answer.evidence].map((row) => row.key).filter(Boolean),
  });
}

function answeredTrade(answer: Answer, projects: Project[], question: string, plan?: Plan) {
  if (plan?.grain === "others" || plan?.grain === "project") return "";
  const candidates = [
    plan?.trade,
    namedTrade(question, projects),
    answer.slots?.trade,
    /trade/i.test(answer.cardTitle) ? answer.rank[0]?.label : "",
    plan?.grain === "one" ? answer.rank[0]?.label : "",
  ];
  for (const candidate of candidates) {
    const trade = realTrade(candidate ?? "", projects);
    if (trade) return trade;
  }
  return "";
}

function planSource(question: string, answer: Answer) {
  const planned = plansFromQuestion(question)[0]?.source;
  if (planned) return planned;
  if (/doxel/i.test(answer.sourceLine) || asksProgress(question)) return "doxel-progress";
  if (/primavera|p6/i.test(answer.sourceLine) || clauseKind(question) === "finish" || clauseKind(question) === "critical") return "p6-schedule";
  if (/\bacc\b/i.test(question)) return "acc-issues";
  if (/\bpunch\b/i.test(question)) return "procore-punch";
  if (/\brfis?\b/i.test(question)) return "procore-rfi";
  return "";
}

function withKeptSlots(answer: Answer, prior: Answer): Answer {
  return prior.slots ? withSlots(answer, prior.slots) : answer;
}

function keepSubject(answer: Answer, lead: string, slots?: AnswerSlots | null): Answer {
  return { ...answer, lead, slots: slots ?? answer.slots };
}

function withoutRepeatedTitle(answer: Answer): Answer {
  const titles = [...answer.list, ...answer.evidence].map((row) => row.title).filter(Boolean);
  if (answer.callout && titles.some((title) => answer.callout.includes(title))) return { ...answer, callout: "" };
  return answer;
}

function notes(projects: Project[]) {
  return projects
    .map((project) => {
      const sources = project.datasets
        .filter((dataset) => dataset.versions.some((version) => version.current))
        .map((dataset) => `${dataset.name} (${dataset.preset || "file"})`)
        .join(", ");
      return `${project.name}. Places: ${project.locations.map((place) => place.name).join(", ") || "none"}. Trades: ${project.trades.join(", ") || "none"}. Companies: ${project.companies.join(", ") || "none"}. Sources: ${sources || "none"}.`;
    })
    .join("\n");
}

export async function plansFor(projects: Project[], question: string, earlier: string[] = []) {
  void earlier;
  return modelPlans(question, notes(projects));
}

async function modelPlans(question: string, context: string, turns: ChatTurn[] = [], slots: AnswerSlots | null = null) {
  const history = turns.length
    ? `Recent chat:\n${turns.map((turn) => `Q: ${turn.question}\nA: ${[turn.answer.lead, turn.answer.rest].filter(Boolean).join(" ")}\nSlots: ${JSON.stringify(turn.answer.slots ?? {})}`).join("\n")}\n\n`
    : "";
  const kept = slots ? `Last real slots: ${JSON.stringify(slots)}\n\n` : "";
  const first = await complete(PLAN_PROMPT, `Project notes:\n${context}\n\n${history}${kept}Question: ${question}`);
  const parsed = parsePlans(first);
  if (parsed) return parsed;
  const second = await complete(PLAN_PROMPT, `Return JSON only.\n\n${history}${kept}Question: ${question}\n\n${context}`);
  return parsePlans(second);
}

async function complete(system: string, user: string) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const models = [process.env.OPENAI_MODEL, "gpt-4o", "gpt-4o-mini"].filter((item, index, all): item is string => Boolean(item) && all.indexOf(item) === index);
  for (const model of models) {
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        signal: AbortSignal.timeout(20000),
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
      });
      if (!response.ok) continue;
      const body = (await response.json()) as { choices?: { message?: { content?: string } }[] };
      const text = body.choices?.[0]?.message?.content ?? null;
      if (text) return text;
    } catch {
      continue;
    }
  }
  return null;
}

function parsePlans(text: string | null) {
  const body = json(text);
  if (!body || !Array.isArray(body.parts)) return null;
  const plans = body.parts.map(asPlan).filter((plan): plan is Plan => plan !== null);
  return plans.length ? plans : null;
}

function asPlan(value: unknown): Plan | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const ask = row.ask;
  if (ask !== "list" && ask !== "count" && ask !== "group" && ask !== "trend" && ask !== "missing" && ask !== "clarify" && ask !== "outside") return null;
  const source = typeof row.source === "string" ? row.source : "";
  const known = source === "issues" || source === "" || (PRESET_IDS as readonly string[]).includes(source);
  return {
    text: typeof row.text === "string" ? row.text : "",
    ask: ask as PlanAsk,
    meaning: isMeaning(row.meaning) ? row.meaning : "any",
    overdue: row.overdue === true,
    olderThanDays: typeof row.olderThanDays === "number" ? row.olderThanDays : null,
    limit: typeof row.limit === "number" ? row.limit : null,
    sort: row.sort === "oldest" || row.sort === "overdue" ? row.sort : "count",
    source: known ? (source as Plan["source"]) : "",
    place: text(row.place),
    trade: text(row.trade),
    company: text(row.company),
    project: text(row.project),
    groupBy: row.groupBy === "place" || row.groupBy === "trade" || row.groupBy === "company" || row.groupBy === "project" || row.groupBy === "source" ? row.groupBy : "",
    missing: text(row.missing),
    measure: isMeasure(row.measure) ? row.measure : "",
    grain: isGrain(row.grain) ? row.grain : "",
    turn: isTurn(row.turn) ? row.turn : "",
    excludeTrade: text(row.excludeTrade),
  };
}

function isMeaning(value: unknown): value is Meaning | "any" {
  return value === "open" || value === "closed" || value === "draft" || value === "unknown" || value === "any";
}

function isMeasure(value: unknown): value is PlanMeasure {
  return value === "progress" || value === "finish" || value === "critical" || value === "records" || value === "";
}

function isGrain(value: unknown): value is PlanGrain {
  return value === "trade" || value === "place" || value === "category" || value === "project" || value === "one" || value === "others" || value === "";
}

function isTurn(value: unknown): value is PlanTurn {
  return value === "stay" || value === "leave" || value === "return" || value === "fresh" || value === "";
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function json(text: string | null) {
  if (!text) return null;
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function folded(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function quiet(question: string): Answer {
  return {
    question,
    lead: "",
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
