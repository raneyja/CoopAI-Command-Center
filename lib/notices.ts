import { structureById } from "./setup";
import type { Fail, Rank } from "./types";
import { RANK_CHAIN } from "./types";

const RANKS = new Set<string>(RANK_CHAIN);

export function failQuery(fail: Fail) {
  const query = new URLSearchParams();
  query.set("n", fail.code);
  if (fail.name) query.set("name", fail.name);
  if (fail.child) query.set("child", fail.child);
  if (fail.parent) query.set("parent", fail.parent);
  if (fail.structureId) query.set("structure", fail.structureId);
  return query.toString();
}

export function noticeText(input: {
  n?: string;
  name?: string;
  child?: string;
  parent?: string;
  structure?: string;
}) {
  const name = plain(input.name);
  const child = rankOf(input.child);
  const parent = rankOf(input.parent);
  switch (input.n) {
    case "need-project-name":
      return "Name the project.";
    case "need-place-name":
      return "Name the place.";
    case "short-name":
      return "Use a shorter name.";
    case "need-structure":
      return "Choose a location structure.";
    case "missing-project":
      return "That project is not here.";
    case "missing-place":
      return "That place is not on this project.";
    case "dup-place":
      return name ? `${name} is already there.` : "That place is already there.";
    case "bad-rank": {
      const structure = input.structure ? structureById(input.structure) : null;
      return structure
        ? `This project uses ${structure.label}.`
        : "That place is not part of this project.";
    }
    case "need-above":
      return parent ? `Add a ${parent.toLowerCase()} first.` : "Add the place above it first.";
    case "at-top":
      return child
        ? `A ${child.toLowerCase()} sits at the top of this project.`
        : "That place sits at the top of this project.";
    case "belongs":
      if (child && parent) {
        return `A ${child.toLowerCase()} belongs under a ${parent.toLowerCase()}.`;
      }
      return "That place belongs under the one directly above it.";
    case "too-many":
      return "This project already has 400 places.";
    case "bad-zone":
      return "Choose a time zone.";
    case "confirm":
      return "Check the box to remove this project.";
    case "sign-in":
      return "Sign in to add a project.";
    case "admin-only":
      return "An admin does that on this project.";
    case "need-person-name":
      return "Name the person.";
    case "need-email":
      return "Enter an email.";
    case "bad-email":
      return "Enter a work email.";
    case "bad-role":
      return "Choose admin, member, or viewer.";
    case "dup-person":
      return "That person is already on this project.";
    case "missing-person":
      return "That person is not on this project.";
    case "need-admin":
      return "This project needs an admin.";
    default:
      return "";
  }
}

function plain(value: string | undefined) {
  if (!value) return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 80);
}

function rankOf(value: string | undefined): Rank | null {
  if (!value || !RANKS.has(value)) return null;
  return value as Rank;
}
