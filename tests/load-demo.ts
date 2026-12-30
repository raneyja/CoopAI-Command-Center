import { readFileSync } from "node:fs";
import path from "node:path";
import { columnsFor } from "../lib/import";
import { readTable } from "../lib/sheet";
import type { ImportDraft, LocationNode, Person, Project } from "../lib/types";
import { onCustomer } from "./on-customer";

const fixtures = path.join(process.cwd(), "tests/fixtures");
const demoDir = path.join(fixtures, "demo");

export const demoAda: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };

export function demoTree(): { name: string; rank: LocationNode["rank"]; parent: string }[] {
  return [
    { name: "Data Center Demo 2025", rank: "Building", parent: "" },
    { name: "Hall A", rank: "Hall", parent: "Data Center Demo 2025" },
    { name: "Hall B", rank: "Hall", parent: "Data Center Demo 2025" },
    { name: "CUP", rank: "Hall", parent: "Data Center Demo 2025" },
    { name: "Floor 1", rank: "Level", parent: "Hall A" },
    { name: "Floor 2", rank: "Level", parent: "Hall A" },
    { name: "Floor 1", rank: "Level", parent: "Hall B" },
    { name: "Floor 2", rank: "Level", parent: "Hall B" },
    { name: "Floor 3", rank: "Level", parent: "Hall B" },
    { name: "Roof", rank: "Level", parent: "Hall B" },
    { name: "Underground", rank: "Level", parent: "Hall B" },
    { name: "LVL 1 NE MECH RM", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "LVL 1 NW MECH RM", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "DRY COOLER WEST", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "LVL 2 NE MECH RM", rank: "Zone", parent: "Hall A/Floor 2" },
    { name: "LVL 3 DATA HALL EAST", rank: "Zone", parent: "Hall B/Floor 3" },
    { name: "HIGH ROOF", rank: "Zone", parent: "Hall B/Roof" },
    { name: "UNDERGROUND SITE", rank: "Zone", parent: "Hall B/Underground" },
    { name: "HA-L1-N", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "Zone A2", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "Panel Room", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "HA-L1-S", rank: "Zone", parent: "Hall A/Floor 1" },
    { name: "HA-L2-N", rank: "Zone", parent: "Hall A/Floor 2" },
    { name: "HA-L2-S", rank: "Zone", parent: "Hall A/Floor 2" },
    { name: "HB-L1-N", rank: "Zone", parent: "Hall B/Floor 1" },
    { name: "HB-L1-S", rank: "Zone", parent: "Hall B/Floor 1" },
    { name: "HB-L2-N", rank: "Zone", parent: "Hall B/Floor 2" },
    { name: "HB-L2-S", rank: "Zone", parent: "Hall B/Floor 2" },
  ];
}

function draftFromTable(
  preset: ImportDraft["preset"],
  name: string,
  fileName: string,
  table: { sheetName: string; headers: string[]; rows: string[][]; exportDate?: string },
  exportDate: string,
): ImportDraft {
  return {
    datasetName: name,
    preset,
    fileName,
    sheetName: table.sheetName,
    exportDate: table.exportDate || exportDate,
    dateOrder: "mdy",
    headers: table.headers,
    rows: table.rows,
    columns: columnsFor(table.headers, null, preset),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

function readDemoTable(fileName: string, bytes: Buffer, sheet?: string) {
  const table = readTable(fileName, bytes, "mdy", sheet);
  if ("code" in table) throw new Error(`Could not read ${fileName}`);
  return table;
}

let demoReady: Promise<Project> | null = null;

export async function loadDemo(person: Person = demoAda): Promise<Project> {
  demoReady ??= buildDemo(person);
  return demoReady;
}

export async function buildDemo(person: Person = demoAda): Promise<Project> {
  const store = await import("../lib/store");
  await onCustomer(person);
  const created = await store.createProjectRecord("production", {
    name: "Data Center - Demo Project 1",
    structureId: "building-hall-level-zone",
    copyFromId: "",
    person,
  });
  if (!created.ok) throw new Error("create");
  const ids = new Map<string, string>();
  for (const place of demoTree()) {
    const parentId = !place.parent
      ? ""
      : place.parent.includes("/")
        ? ids.get(place.parent) ?? ""
        : ids.get(place.parent) ?? "";
    const added = await store.addPlaceRecord("production", person, created.id, { name: place.name, rank: place.rank, parentId });
    if (!added.ok) throw new Error(place.name);
    const saved = (await store.projectFor("production", created.id, person))?.locations.find(
      (item) => item.name === place.name && item.parentId === (parentId || null),
    );
    if (!saved) throw new Error(place.name);
    const key = place.parent.includes("/") ? `${place.parent.split("/").at(-1)}/${place.name}` : place.parent ? `${place.parent}/${place.name}` : place.name;
    ids.set(place.name, saved.id);
    ids.set(key, saved.id);
    if (place.parent) ids.set(`${place.parent}/${place.name}`, saved.id);
  }
  for (const trade of ["Electrical", "Stair", "Device", "Lighting"]) {
    const added = await store.addProjectName("production", person, created.id, "trades", trade);
    if (!added.ok) throw new Error(trade);
  }

  const punchTable = readDemoTable("punch_list.csv", readFileSync(path.join(demoDir, "punch_list.csv")));
  const rfiTable = readDemoTable("rfi_list.csv", readFileSync(path.join(demoDir, "rfi_list.csv")));
  const accTable = readDemoTable("issue-summary.xlsx", readFileSync(path.join(fixtures, "issue-summary.xlsx")), "Issues");
  const p6Table = readDemoTable("DataCenterDemo2025_P6_Schedule.xer", readFileSync(path.join(fixtures, "DataCenterDemo2025_P6_Schedule.xer")));
  const doxelTable = readDemoTable("historical-progress.csv", readFileSync(path.join(demoDir, "historical-progress.csv")));

  const files: ImportDraft[] = [
    draftFromTable("procore-punch", "Procore punch", "punch_list.csv", punchTable, "2026-11-30"),
    draftFromTable("procore-rfi", "Procore RFIs", "rfi_list.csv", rfiTable, "2026-11-30"),
    draftFromTable("acc-issues", "ACC issues", "issue-summary.xlsx", accTable, "2026-11-30"),
    draftFromTable("doxel-progress", "Doxel progress", "historical-progress.csv", doxelTable, "2026-12-06"),
    draftFromTable("p6-schedule", "Primavera P6", "DataCenterDemo2025_P6_Schedule.xer", p6Table, "2026-12-06"),
  ];
  for (const file of files) {
    const started = await store.beginImport("production", person, created.id, file);
    if (!started.ok) throw new Error(file.fileName);
    const accepted = file.preset === "acc-issues"
      ? await store.acceptImport("production", person, created.id, { scope: "full" })
      : await store.acceptImport("production", person, created.id);
    if (!accepted.ok) throw new Error(file.fileName);
  }
  const project = await store.projectFor("production", created.id, person);
  if (!project) throw new Error("project");
  return project;
}
