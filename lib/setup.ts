import type { Rank } from "./types";

export const STRUCTURES: { id: string; ranks: Rank[]; label: string }[] = [
  {
    id: "building-hall-level-zone",
    ranks: ["Building", "Hall", "Level", "Zone"],
    label: "Building → Hall → Level → Zone",
  },
  {
    id: "building-hall-level",
    ranks: ["Building", "Hall", "Level"],
    label: "Building → Hall → Level",
  },
  {
    id: "building-hall",
    ranks: ["Building", "Hall"],
    label: "Building → Hall",
  },
  {
    id: "building-level-zone",
    ranks: ["Building", "Level", "Zone"],
    label: "Building → Level → Zone",
  },
  {
    id: "building-level",
    ranks: ["Building", "Level"],
    label: "Building → Level",
  },
  {
    id: "hall-level-zone",
    ranks: ["Hall", "Level", "Zone"],
    label: "Hall → Level → Zone",
  },
  {
    id: "hall-level",
    ranks: ["Hall", "Level"],
    label: "Hall → Level",
  },
  { id: "hall", ranks: ["Hall"], label: "Hall" },
  { id: "level-zone", ranks: ["Level", "Zone"], label: "Level → Zone" },
  { id: "level", ranks: ["Level"], label: "Level" },
  { id: "building", ranks: ["Building"], label: "Building" },
  { id: "zone", ranks: ["Zone"], label: "Zone" },
];

export const TIME_ZONES: { id: string; label: string }[] = [
  { id: "America/Los_Angeles", label: "Pacific (US)" },
  { id: "America/Denver", label: "Mountain (US)" },
  { id: "America/Phoenix", label: "Arizona" },
  { id: "America/Chicago", label: "Central (US)" },
  { id: "America/New_York", label: "Eastern (US)" },
  { id: "America/Anchorage", label: "Alaska" },
  { id: "Pacific/Honolulu", label: "Hawaii" },
];

export const DEFAULT_TIME_ZONE = "America/Chicago";

export function structureById(id: string) {
  return STRUCTURES.find((item) => item.id === id) ?? null;
}

export function isTimeZone(id: string) {
  return TIME_ZONES.some((zone) => zone.id === id);
}

export function timeZoneLabel(id: string) {
  return TIME_ZONES.find((zone) => zone.id === id)?.label ?? "Central (US)";
}
