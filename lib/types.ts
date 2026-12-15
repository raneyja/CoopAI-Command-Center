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

export type Project = {
  id: string;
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
