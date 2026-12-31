export type ListRow = {
  projectId: string;
  datasetId: string;
  key: string;
  title: string;
  place: string;
  due: string;
  overdue: string;
  ball: string;
  status: string;
  source: string;
  color: string;
};

export type RankRow = {
  label: string;
  count: number;
  total: number;
  overdue: number;
  asOf: string;
  source: string;
  color: string;
  days?: number | null;
  percent?: number | null;
  finish?: string;
};

export type AnswerSource = {
  name: string;
  asOf: string;
  color: string;
};

export type Answer = {
  question: string;
  lead: string;
  rest: string;
  scopes: string[];
  asOf: string;
  /** Older saved answers stored the sources as one line. New answers keep `sources`. */
  sourceLine: string;
  sources: AnswerSource[];
  visual: "none" | "list" | "rank" | "line";
  cardTitle: string;
  list: ListRow[];
  evidence: ListRow[];
  more: number;
  rank: RankRow[];
  line: { date: string; count: number }[];
  callout: string;
  gaps: string[];
  followups: string[];
  /** Tool calls behind this answer. Absent on answers saved before tool calling. */
  calls?: ToolCall[];
};

export type ToolArgs = Record<string, unknown>;

export type ToolCall = {
  name: string;
  args: ToolArgs;
  result: { ok?: unknown; [key: string]: unknown };
};

export type ChatTurn = { question: string; answer: Answer };

const LONG_DATE = /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/;

/** Sources this answer used. Saved answers from before the list still open from the old line. */
export function sourcesOf(answer: Pick<Answer, "sources" | "sourceLine">): AnswerSource[] {
  if (answer.sources?.length) return answer.sources;
  const line = answer.sourceLine?.trim() ?? "";
  if (!line) return [];
  return line.split("; ").filter(Boolean).map((part) => {
    const bits = part.split(" · ").map((bit) => bit.trim()).filter(Boolean);
    const name = bits[0] ?? part;
    const dates = bits.slice(1);
    const asOf = dates.find((bit) => LONG_DATE.test(bit)) ?? dates.at(-1) ?? "";
    return { name, asOf, color: "#9A9A96" };
  });
}

export function plainAnswer(question: string, lead = ""): Answer {
  return {
    question,
    lead,
    rest: "",
    scopes: [],
    asOf: "",
    sourceLine: "",
    sources: [],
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
