import assert from "node:assert/strict";
import test from "node:test";
import { addPlace, placePath, removePlace, structureHelp, summarizePlaces } from "../lib/locations";
import { noticeText } from "../lib/notices";
import type { Project, Rank } from "../lib/types";

const banned = ["catalog", "lookup", "partial", "register", "field", "publication", "not established"];

function project(ranks: Rank[], id = "p1"): Project {
  return {
    id,
    name: "Job",
    owner: "",
    timeZone: "America/Chicago",
    structureId: "custom",
    ranks,
    locations: [],
    members: [],
    trades: [],
    companies: [],
    questions: [],
  };
}

test("a level belongs to its hall, and a plant can sit with nothing under it", () => {
  const job = project(["Building", "Hall", "Level", "Zone"]);
  assert.equal(addPlace(job, { id: "b", name: "Main", rank: "Building", parentId: null }).ok, true);
  assert.equal(addPlace(job, { id: "h", name: "Hall B", rank: "Hall", parentId: "b" }).ok, true);
  assert.equal(addPlace(job, { id: "l", name: "Level 2", rank: "Level", parentId: "h" }).ok, true);
  assert.equal(addPlace(job, { id: "c", name: "CUP", rank: "Hall", parentId: "b" }).ok, true);

  const level = job.locations.find((place) => place.name === "Level 2");
  assert.equal(level?.parentId, "h");
  const plant = job.locations.find((place) => place.name === "CUP");
  assert.equal(plant?.parentId, "b");
  assert.equal(
    job.locations.some((place) => place.parentId === "c"),
    false,
  );
  assert.equal(summarizePlaces(job), "1 building · 1 hall · CUP · 1 level");

  const skipped = addPlace(job, { id: "x", name: "Level 9", rank: "Level", parentId: "b" });
  assert.equal(skipped.ok, false);
  if (!skipped.ok) assert.equal(skipped.code, "belongs");

  assert.equal(removePlace(job, "h").ok, true);
  assert.equal(
    job.locations.some((place) => place.name === "Level 2"),
    false,
  );
  assert.equal(
    job.locations.some((place) => place.name === "CUP"),
    true,
  );
});

test("a shorter structure rejects a rank it does not use", () => {
  const job = project(["Hall", "Level"], "p2");
  const building = addPlace(job, { id: "b", name: "Main", rank: "Building", parentId: null });
  assert.equal(building.ok, false);
  assert.equal(addPlace(job, { id: "h", name: "Hall A", rank: "Hall", parentId: null }).ok, true);
  assert.equal(addPlace(job, { id: "l", name: "Level 1", rank: "Level", parentId: "h" }).ok, true);
  assert.match(structureHelp(job.ranks), /Hall → Level/);
});

test("inside names a hall by the building it sits in, and a new level stays under that hall", () => {
  const job = project(["Building", "Hall", "Level", "Zone"]);
  assert.equal(addPlace(job, { id: "b1", name: "CoopAI demo - Building 1", rank: "Building", parentId: null }).ok, true);
  assert.equal(addPlace(job, { id: "b2", name: "Data Center Demo 2025", rank: "Building", parentId: null }).ok, true);
  assert.equal(addPlace(job, { id: "h1", name: "Hall A", rank: "Hall", parentId: "b1" }).ok, true);
  assert.equal(addPlace(job, { id: "h2", name: "Hall A", rank: "Hall", parentId: "b2" }).ok, true);
  assert.equal(addPlace(job, { id: "f", name: "Floor 1", rank: "Level", parentId: "h2" }).ok, true);
  assert.equal(placePath(job.locations, "h1"), "CoopAI demo - Building 1 · Hall A");
  assert.equal(placePath(job.locations, "h2"), "Data Center Demo 2025 · Hall A");
  assert.equal(placePath(job.locations, "b2"), "Data Center Demo 2025");
  assert.equal(placePath(job.locations, "f"), "Data Center Demo 2025 · Hall A · Floor 1");
  assert.equal(addPlace(job, { id: "l", name: "Floor 2", rank: "Level", parentId: "h2" }).ok, true);
  assert.equal(job.locations.filter((place) => place.name === "Hall A").length, 2);
  assert.equal(job.locations.find((place) => place.id === "l")?.parentId, "h2");
});

test("notices stay in plain words", () => {
  const samples = [
    noticeText({ n: "belongs", child: "Level", parent: "Hall" }),
    noticeText({ n: "need-above", parent: "Hall" }),
    noticeText({ n: "at-top", child: "Building" }),
    noticeText({ n: "bad-rank", structure: "hall-level" }),
    structureHelp(["Building", "Hall", "Level", "Zone"]),
    summarizePlaces(project(["Hall"])),
  ];
  for (const sentence of samples) {
    const lower = sentence.toLowerCase();
    for (const word of banned) {
      assert.equal(lower.includes(word), false, `${sentence} includes ${word}`);
    }
  }
});
