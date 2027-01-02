import { structureById } from "./setup";
import type { Added, Fail, Rank } from "./types";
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

export function addedQuery(what: "trade" | "company" | "place" | "person", result: Added) {
  const query = new URLSearchParams();
  query.set("n", "added");
  query.set("added", String(result.added));
  query.set("skipped", String(result.skipped));
  query.set("what", what);
  return query.toString();
}

export function noticeText(input: {
  n?: string;
  name?: string;
  child?: string;
  parent?: string;
  structure?: string;
  added?: string;
  skipped?: string;
  what?: string;
}) {
  const name = plain(input.name);
  const child = rankOf(input.child);
  const parent = rankOf(input.parent);
  switch (input.n) {
    case "need-project-name":
      return "Name the project.";
    case "need-company-name":
      return "Name the company.";
    case "missing-page":
      return "This page is not here.";
    case "missing-customer":
      return "That customer is not here.";
    case "bad-date":
      return "Enter a date.";
    case "bad-status":
      return "Choose Active, Suspended, or Ended.";
    case "bad-seats":
      return "Enter the seat count.";
    case "seats-used":
      return "The seats are used.";
    case "seats-cut":
      return "The seats already used cannot be cut.";
    case "need-customer-admin":
      return "This customer needs an admin.";
    case "need-first-admin":
      return "The first invite needs an admin.";
    case "person-suspended":
      return "That person is suspended.";
    case "vendor-held":
      return "CoopAI made that change.";
    case "need-confirm":
      return "Confirm that change.";
    case "has-admin":
      return "This customer already has an admin.";
    case "dup-invite":
      return "That invite is already on this customer.";
    case "missing-invite":
      return "That invite link is not here.";
    case "invite-expired":
      return "This invite link has ended.";
    case "invite-email":
      return name ? `This invite is for ${name}.` : "This invite is for a different email.";
    case "invite-sent":
      return "The invite was sent.";
    case "invite-resent":
      return "The invite was sent again.";
    case "invite-saved":
      return "The invite was saved and the email did not send.";
    case "customer-created":
      return "The customer was created.";
    case "subscription-saved":
      return "The subscription was saved.";
    case "operator-added":
      return "The operator was added.";
    case "operator-removed":
      return "The operator was removed.";
    case "founder-only":
      return "Only the first operator can change the operator list.";
    case "dup-operator":
      return "That person is already an operator.";
    case "missing-operator":
      return "That operator is not here.";
    case "keep-founder":
      return "The first operator stays on the list.";
    case "not-created":
      return "The project was not created.";
    case "need-place-name":
      return "Name the place.";
    case "need-place-choice":
      return "Choose the kind of place and where it sits.";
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
      return "Choose a role.";
    case "dup-person":
      return "That person is already on this project.";
    case "dup-customer":
      return "That person already belongs to another customer.";
    case "dup-member-name":
      return "That name is already on this project.";
    case "missing-person":
      return "That person is not on this project.";
    case "need-admin":
      return "This project needs an admin.";
    case "import-role":
      return "An admin or a member imports a file.";
    case "need-import-name":
      return "Name this import.";
    case "bad-file":
      return "Use a CSV, Excel, XER, or P6 XML file.";
    case "empty-file":
      return "This file has no rows.";
    case "big-file":
      return "Use a file under 8 MB.";
    case "too-many-rows":
      return "This file has more than 5,000 rows.";
    case "too-many-columns":
      return "This file has more than 200 columns.";
    case "need-export-date":
      return "Enter the export date.";
    case "bad-order":
      return "Choose month/day/year or day/month/year.";
    case "missing-import":
      return "Upload a file first.";
    case "rejected-file":
      return name ? `The ${name} column is missing, so this file was not accepted.` : "This file was not accepted.";
    case "need-label":
      return "Say whether this file is the full list, one trade, or a capped export.";
    case "need-schedule-first":
      return "Upload the schedule first.";
    case "need-places":
      return "Confirm the places before this schedule is accepted.";
    case "bad-tree":
      return "Those places do not fit this project.";
    case "place-in-use":
      return "A place that accepted records still use stays unless you confirm the removal.";
    case "need-choice":
      return "Choose what each column is for.";
    case "need-number":
      return "Choose the column for the item number.";
    case "need-status":
      return "Choose the column for the status.";
    case "dup-use":
      return name ? `${name} is chosen more than once.` : "A column is chosen more than once.";
    case "need-trade-name":
      return "Name the trade.";
    case "need-company-name":
      return "Name the company.";
    case "dup-trade":
      return "That trade is already on this project.";
    case "dup-company":
      return "That company is already on this project.";
    case "too-many-names":
      return "This list already has 200 names.";
    case "need-dashboard-name":
      return "Name the dashboard.";
    case "dup-dashboard":
      return "That dashboard is already there.";
    case "missing-dashboard":
      return "That dashboard is not here.";
    case "dashboard-role":
      return "Ask your admin to save a dashboard.";
    case "dashboard-owner":
      return "Only the person who saved this dashboard can remove it.";
    case "too-many-dashboards":
      return "There are already 30 dashboards here.";
    case "too-many-charts":
      return "This dashboard already has 12 charts.";
    case "need-chart":
      return "Name the chart.";
    case "added":
      return addedSentence(input.added, input.skipped, input.what);
    default:
      return "";
  }
}

function addedSentence(addedRaw: string | undefined, skippedRaw: string | undefined, what: string | undefined) {
  const added = Number(addedRaw);
  const skipped = Number(skippedRaw);
  if (!Number.isInteger(added) || added < 1 || added > 400) return "";
  if (!Number.isInteger(skipped) || skipped < 0 || skipped > 400) return "";
  const words: Record<string, [string, string]> = {
    trade: ["trade", "trades"],
    company: ["company", "companies"],
    place: ["place", "places"],
    person: ["person", "people"],
    value: ["value", "values"],
  };
  const pair = what ? words[what] : undefined;
  if (!pair) return "";
  const head = added === 1 ? `1 ${pair[0]} was added` : `${added} ${pair[1]} were added`;
  if (skipped === 0) return `${head}.`;
  const tail = skipped === 1 ? "1 was skipped" : `${skipped} were skipped`;
  return `${head}, and ${tail}.`;
}

function plain(value: string | undefined) {
  if (!value) return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 80);
}

function rankOf(value: string | undefined): Rank | null {
  if (!value || !RANKS.has(value)) return null;
  return value as Rank;
}
