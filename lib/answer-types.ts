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

export type Answer = {
  question: string;
  lead: string;
  rest: string;
  scopes: string[];
  asOf: string;
  sourceLine: string;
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

export function plainAnswer(question: string, lead = ""): Answer {
  return {
    question,
    lead,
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
