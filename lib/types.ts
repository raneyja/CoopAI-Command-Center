export const RANK_CHAIN = ["Building", "Hall", "Level", "Zone"] as const;

export type Rank = (typeof RANK_CHAIN)[number];

export type DataStage = "production" | "preview";

export type LocationNode = {
  id: string;
  name: string;
  rank: Rank;
  parentId: string | null;
};

export type Project = {
  id: string;
  name: string;
  owner: string;
  timeZone: string;
  structureId: string;
  ranks: Rank[];
  locations: LocationNode[];
  trades: string[];
  companies: string[];
  questions: string[];
};

export type Fail = {
  ok: false;
  code: string;
  name?: string;
  child?: Rank;
  parent?: Rank;
  structureId?: string;
};

export type Ok = { ok: true };

export type Created = { ok: true; id: string };
