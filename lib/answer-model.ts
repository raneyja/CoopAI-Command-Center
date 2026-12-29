import { answerFromPlans, followUpAnswer, holdsEarlier, isListFollowUp, keepAskedSources, namesNewScope, plansFromQuestion, scopeNames, usesLocalAnswer, type Answer, type Plan, type PlanAsk } from "./answer";
import { lastRealAnswer, recentChat, resolveFollowUp, type ChatTurn } from "./chat-context";
import type { Meaning, Project } from "./types";
import { PRESET_IDS } from "./types";

export const PLAN_PROMPT = `Split the question into parts. Return JSON with a parts array. Each part has text, ask (list, count, group, trend, or missing), meaning (open, closed, draft, unknown, or any), overdue (true or false), olderThanDays (a number or null), limit (a number or null), sort (count, oldest, or overdue), source (procore-rfi, procore-punch, acc-issues, cxalloy-issues, doxel-progress, p6-schedule, issues, or empty), place, trade, company, project, groupBy (place, trade, company, project, source, or empty), and missing (a short name when ask is missing, otherwise empty).

A question keeps a place, trade, company, or project when the question names it. Do not drop that name because the part text is shorter than the question. A two-part question gives each part only the filters that part asked for. A missing part does not narrow another part. A part sets meaning to open, closed, or draft only when that part asks about that status. Words that ask for what is still open ask for open. Leave meaning as any when the part does not ask about a status.

A part that asks how many punch items, RFIs, or issues uses count. A part that asks to see the records uses list. A progress vs plan question uses source doxel-progress, including ranking, comparison, breakdown, behind or ahead, and how many days behind. Trade, area, floor, hall, level, zone, building, category, and project in a progress ranking are the thing to compare, not a missing name. How many days behind is progress. How many punch items is a punch count. Schedule activities are not punch items, RFIs, issues, or a general open-item count, unless the part asks about the schedule. A part with no data source here uses missing. A finish-date question and a critical-path question come from the accepted Primavera P6 schedule. When no schedule is accepted, those parts say the schedule is not in the files. Company ranking, change over time, and who is holding the job up have no data here.

Plan each question from the files accepted at that moment. A file still in import is not used. The question you receive may already be a rewritten follow-up that names the kept trade, place, source, status, and records. Keep those names. Read every new question as its own ask first. A question that stands alone names enough to answer: a source, a trade, a place, a measure, or the project. Plan that question. Do not keep a trade or place from the recent chat. A question that left the last subject keeps the measure and changes the scope. Plan the rewritten question. Do not keep the trade or place the question replaced. A continuing follow-up fills only the missing slots from the last real answer. A question that names trades, places, floors, areas, or categories keeps that grain. A named status replaces the last status. Keep the last status only when the new question does not name one. Two places named as one path mean both, including places under them. Two sibling places from the last answer still mean either of those places. A place the project does not have is not here. A place name matches that place and the places under it. A finish-date question that names a trade uses that trade. Finish dates is the same measure as finish date. A finish-date question for other trades uses each other trade and that trade's latest scheduled finish. Ordinary words such as should, these, those, that, and closed ones are not a missing place, trade, or file name. Show them lists the last real records, even when the sentence on screen is a gap. After a count, it lists those same records with the earlier count sentence at the top. After a ranking, a list, a chart, or a two-part answer, it keeps that ranking, list, chart, records, sentences, and source line. Are you sure keeps the last answer on screen.`;

export const WRITE_PROMPT = `Write the answer from the tool results only. Return JSON with lead, rest, callout, and gaps. lead is the finding first. rest is one or two more sentences that read those same figures, or empty. gaps is one plain sentence for each part that has no data. An empty list in the results is not a gap. callout names one record from the results only when the table does not already show that title, or is empty. Every number must appear in the results. Do not invent a number, a date, a trade, or a next step. Do not use these words: catalog, lookup, partial, register, field, publication, not established.`;

export async function answerFor(projects: Project[], question: string, earlier: string[] = [], last?: Answer, recent: ChatTurn[] = []): Promise<Answer> {
  const turns = recentChat(recent, earlier, last);
  const prior = turns.map((turn) => turn.question);
  const previous = last ?? turns.at(-1)?.answer;
  if (prior.length > 0 && holdsEarlier(question, prior[prior.length - 1], scopeNames(projects))) {
    if (previous) return { ...previous, question };
    const kept = await answerFor(projects, prior[prior.length - 1], prior.slice(0, -1));
    return { ...kept, question };
  }
  if (prior.length > 0 && isListFollowUp(question) && !namesNewScope(question)) {
    const kept = lastRealAnswer(turns) ?? previous ?? (await answerFor(projects, prior[prior.length - 1], prior.slice(0, -1)));
    const listed = followUpAnswer(projects, question, kept);
    if (listed) return withoutRepeatedTitle(listed);
  }
  const resolved = resolveFollowUp(projects, question, turns);
  if (resolved.missingPlace) {
    return withoutRepeatedTitle({ ...quiet(question), lead: `${resolved.missingPlace} is not here.` });
  }
  const asked = resolved.question;
  if (usesLocalAnswer(asked)) {
    const local = answerFromPlans(projects, asked, []);
    if (local.lead || local.gaps.length) return withoutRepeatedTitle({ ...local, question });
  }
  const plannedFromQuestion = plansFromQuestion(asked);
  if (plannedFromQuestion.length) return withoutRepeatedTitle({ ...answerFromPlans(projects, asked, plannedFromQuestion), question });
  if (!process.env.OPENAI_API_KEY) {
    return { ...quiet(question), lead: "A model needs to be connected." };
  }
  const history = resolved.stance === "stay" ? turns : [];
  const planned = await modelPlans(asked, notes(projects), history, resolved.stance);
  if (!planned) {
    const local = answerFromPlans(projects, asked, []);
    if (local.lead || local.gaps.length) return withoutRepeatedTitle({ ...local, question });
    return { ...quiet(question), lead: "That question did not come back in a form that can be checked." };
  }
  const local = answerFromPlans(projects, asked, keepAskedSources(asked, planned));
  return withoutRepeatedTitle({ ...local, question });
}

function withoutRepeatedTitle(answer: Answer): Answer {
  const titles = [...answer.list, ...answer.evidence].map((row) => row.title).filter(Boolean);
  if (answer.callout && titles.some((title) => answer.callout.includes(title))) return { ...answer, callout: "" };
  return answer;
}

function compact(answer: Answer) {
  return {
    lead: answer.lead,
    rest: answer.rest,
    scopes: answer.scopes,
    asOf: answer.asOf,
    list: answer.list.map((row) => ({ key: row.key, title: row.title, place: row.place, overdue: row.overdue, ball: row.ball })),
    rank: answer.rank.map((row) => ({ label: row.label, count: row.count, total: row.total, overdue: row.overdue })),
    line: answer.line,
    gaps: answer.gaps,
  };
}

function numbersIn(text: string) {
  return text.match(/\d+/g)?.map((item) => Number(item)) ?? [];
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

async function modelPlans(question: string, context: string, turns: ChatTurn[] = [], stance: "alone" | "stay" | "leave" = "alone") {
  const history = turns.length
    ? `Recent chat:\n${turns.map((turn) => `Q: ${turn.question}\nA: ${[turn.answer.lead, turn.answer.rest].filter(Boolean).join(" ")}`).join("\n")}\n\n`
    : "";
  const told = stance === "stay"
    ? ""
    : stance === "leave"
      ? "This question left the last subject. Plan only the question below. Do not keep a trade or place from an earlier answer.\n\n"
      : "This question stands alone. Plan only the question below. Do not keep a trade or place from an earlier answer.\n\n";
  const first = await complete(PLAN_PROMPT, `Project notes:\n${context}\n\n${history}${told}Question: ${question}`);
  const parsed = parsePlans(first);
  if (parsed) return parsed;
  const second = await complete(PLAN_PROMPT, `Return JSON only.\n\n${history}${told}Question: ${question}\n\n${context}`);
  return parsePlans(second);
}

async function modelWrite(question: string, results: string) {
  const first = await complete(WRITE_PROMPT, `Question: ${question}\n\nResults:\n${results}`);
  const parsed = parseWrite(first);
  if (parsed) return parsed;
  return parseWrite(await complete(WRITE_PROMPT, `Results:\n${results}`));
}

function parsePlans(text: string | null) {
  const body = json(text);
  if (!body || !Array.isArray(body.parts)) return null;
  const plans = body.parts.map(asPlan).filter((plan): plan is Plan => plan !== null);
  return plans.length ? plans : null;
}

function parseWrite(text: string | null) {
  const body = json(text);
  if (!body || typeof body.lead !== "string") return null;
  return {
    lead: body.lead,
    rest: typeof body.rest === "string" ? body.rest : "",
    callout: typeof body.callout === "string" ? body.callout : "",
    gaps: strings(body.gaps),
  };
}

function asPlan(value: unknown): Plan | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const ask = row.ask;
  if (ask !== "list" && ask !== "count" && ask !== "group" && ask !== "trend" && ask !== "missing") return null;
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
  };
}

function isMeaning(value: unknown): value is Meaning | "any" {
  return value === "open" || value === "closed" || value === "draft" || value === "unknown" || value === "any";
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function strings(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function json(text: string | null) {
  if (!text) return null;
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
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

async function complete(system: string, user: string) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    return body.choices?.[0]?.message?.content ?? null;
  } catch {
    return null;
  }
}
