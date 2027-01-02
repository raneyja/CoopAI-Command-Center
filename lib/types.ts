export const RANK_CHAIN = ["Building", "Hall", "Level", "Zone"] as const;

export type Rank = (typeof RANK_CHAIN)[number];

export type DataStage = "production" | "preview";

export type LocationNode = {
  id: string;
  name: string;
  rank: Rank;
  parentId: string | null;
};

export const ROLES = ["admin", "member", "viewer"] as const;

export type Role = (typeof ROLES)[number];

export type Member = {
  id: string;
  sub: string;
  email: string;
  name: string;
  role: Role;
};

export type Person = {
  sub: string;
  email: string;
  name: string;
};

export type CustomerRole = "admin" | "standard";

export const PERSON_STATUSES = ["invited", "active", "suspended", "revoked", "expired"] as const;

export type PersonStatus = (typeof PERSON_STATUSES)[number];

export type HeldBy = "customer" | "vendor";

export type CustomerPerson = {
  sub: string;
  email: string;
  name: string;
  admin?: boolean;
  role?: CustomerRole;
  projectIds?: string[];
  status?: "active" | "suspended" | "revoked";
  heldBy?: HeldBy;
};

export const SUBSCRIPTION_STATUSES = ["active", "suspended", "ended"] as const;

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export type Subscription = {
  startDate: string;
  endDate: string;
  seats: number;
  status: SubscriptionStatus;
};

export type CustomerInvite = {
  id: string;
  name: string;
  email: string;
  role: CustomerRole;
  token?: string;
  invitedBy?: string;
  sentAt?: string;
  expiresAt?: string;
  expiredLogged?: boolean;
};

export type AuditLine = {
  id: string;
  customerId: string;
  at: string;
  who: string;
  what: string;
  actorId?: string;
  action?: string;
  targetEmail?: string;
};

export type Customer = {
  id: string;
  name: string;
  people: CustomerPerson[];
  subscription?: Subscription;
  invites?: CustomerInvite[];
  legacyRoles?: boolean;
  endedOn?: string;
  filesDeleted?: boolean;
};

export const COLUMN_USES = [
  "number",
  "title",
  "status",
  "location",
  "trade",
  "company",
  "ball",
  "due",
  "created",
  "closed",
  "report",
  "category",
  "floor",
  "zone",
  "installed",
  "total",
  "unit",
  "percent",
  "planned",
  "ahead",
  "start",
  "finish",
  "plannedStart",
  "plannedFinish",
  "actualFinish",
  "baselineFinish",
  "float",
  "critical",
  "dataDate",
  "scheduledFinish",
] as const;

export type ColumnUse = (typeof COLUMN_USES)[number];

export type ColumnPick = ColumnUse | "skip" | "";

export type Meaning = "open" | "closed" | "draft" | "unknown";

export type DateOrder = "mdy" | "dmy";

export type ColumnChoice = { header: string; use: ColumnPick };

export type ValueChoice = { raw: string; to: string };

export type NameKind = "company" | "trade";

export const PRESET_IDS = ["procore-rfi", "procore-punch", "acc-issues", "cxalloy-issues", "doxel-progress", "p6-schedule"] as const;

export type PresetId = (typeof PRESET_IDS)[number] | "";

export type ImportDraft = {
  datasetName: string;
  preset: PresetId;
  fileName: string;
  sheetName: string;
  exportDate: string;
  dateOrder: DateOrder;
  headers: string[];
  rows: string[][];
  columns: ColumnChoice[];
  valuesConfirmed: boolean;
  places: ValueChoice[];
  statuses: ValueChoice[];
  trades: ValueChoice[];
  companies: ValueChoice[];
  leftAt?: "upload" | "columns" | "places" | "values" | "review";
  /** Suggestions the model made for this import. Asked once. */
  modelNames?: { kind: NameKind; raw: string; to: string }[];
  /** Tree the model recommended for this schedule. Asked once, with one retry. */
  placeRecommend?: { asked: true; failed: boolean; needKey?: boolean; places: { id: string; name: string; rank: Rank; parentId: string | null }[] };
  /** The admin confirmed this schedule's places. */
  treeConfirmed?: boolean;
};

export type ImportRecord = {
  key: string;
  title: string;
  statusRaw: string;
  meaning: Meaning;
  locationRaw: string;
  placeId: string | null;
  tradeRaw: string;
  trade: string | null;
  companyRaw: string;
  company: string | null;
  ball: string;
  due: string | null;
  dueRaw: string;
  created: string | null;
  createdRaw: string;
  closed: string | null;
  closedRaw: string;
  conflicts: string[];
  originals: Record<string, string>[];
  reportDate?: string | null;
  category?: string;
  floorRaw?: string;
  zoneRaw?: string;
  floorId?: string | null;
  zoneId?: string | null;
  installed?: number | null;
  total?: number | null;
  unit?: string;
  planned?: number | null;
  aheadBehind?: number | null;
  rollup?: boolean;
  start?: string | null;
  finish?: string | null;
  plannedStart?: string | null;
  plannedFinish?: string | null;
  actualFinish?: string | null;
  baselineFinish?: string | null;
  percentComplete?: number | null;
  totalFloat?: number | null;
  critical?: boolean;
  dataDate?: string | null;
  scheduledFinish?: string | null;
  startRaw?: string;
  finishRaw?: string;
  plannedStartRaw?: string;
  plannedFinishRaw?: string;
  actualFinishRaw?: string;
  baselineFinishRaw?: string;
  dataDateRaw?: string;
  scheduledFinishRaw?: string;
};

export type ImportVersion = {
  id: string;
  exportDate: string;
  acceptedAt: string;
  acceptedBy: string;
  fileName: string;
  label: string;
  current: boolean;
  records: ImportRecord[];
  recordCount?: number;
  openCount?: number;
  needsReview?: boolean;
  scheduleDates?: "current";
  needsScheduleReimport?: boolean;
  /** Changes whenever the stored records of this version are rewritten. */
  revision?: string;
};

export type RejectedImport = {
  id: string;
  exportDate: string;
  rejectedAt: string;
  rejectedBy: string;
  fileName: string;
  reason: string;
};

export type Dataset = {
  id: string;
  name: string;
  preset: PresetId;
  dateOrder: DateOrder;
  columns: { header: string; use: ColumnUse | "skip" }[];
  places: ValueChoice[];
  statuses: ValueChoice[];
  trades: ValueChoice[];
  companies: ValueChoice[];
  versions: ImportVersion[];
  rejections: RejectedImport[];
};

export type SavedCall = {
  name: string;
  args: Record<string, unknown>;
};

export type SavedChart = {
  id: string;
  title: string;
  question: string;
  /** Charts saved before tool calling have only a question. */
  calls?: SavedCall[];
};

export type Dashboard = {
  id: string;
  name: string;
  owner: string;
  ownerSub?: string;
  customerId?: string;
  charts: SavedChart[];
};

export type Project = {
  id: string;
  customerId?: string;
  name: string;
  owner: string;
  timeZone: string;
  structureId: string;
  ranks: Rank[];
  locations: LocationNode[];
  members: Member[];
  trades: string[];
  companies: string[];
  questions: string[];
  datasets: Dataset[];
  dashboards: Dashboard[];
  draft: ImportDraft | null;
  /** Spellings a person confirmed are the same company or trade. */
  nameMatches?: { kind: NameKind; from: string; to: string }[];
  /** Pairs a person said are different, so they are not suggested again. */
  keptApart?: { kind: NameKind; a: string; b: string }[];
  /** The admin confirmed this project's places from a schedule. */
  treeFromSchedule?: boolean;
  /** Which hall a file floor belongs to, when that floor name sits in more than one hall. */
  floorHalls?: { kind: string; floor: string; hallId: string }[];
};

export type Fail = {
  ok: false;
  code: string;
  name?: string;
  child?: Rank;
  parent?: Rank;
  structureId?: string;
};

export type Ok = { ok: true; sent?: boolean };

export type Added = { ok: true; added: number; skipped: number };

export type Created = { ok: true; id: string };
