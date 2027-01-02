import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { columnGate, columnsFor, parseStoredDate, reviewImport, reviewLines } from "../lib/import";
import { readTable } from "../lib/sheet";
import { noticeText } from "../lib/notices";
import type { ImportDraft, Person, Project } from "../lib/types";
import { onCustomer } from "./on-customer";
import { keepOldImport } from "./keep-old-import";

const banned = ["catalog", "lookup", "partial", "register", "field", "publication", "not established"];

const dir = mkdtempSync(path.join(tmpdir(), "coopai-import-"));
process.env.COOPAI_STORE = path.join(dir, "store.json");

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const viewer: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };

function job(): Project {
  return {
    id: "job",
    name: "Job",
    owner: "Ada",
    timeZone: "America/Chicago",
    structureId: "hall-level",
    ranks: ["Hall", "Level"],
    locations: [
      { id: "hall", name: "Hall B", rank: "Hall", parentId: null },
      { id: "level", name: "Level 2", rank: "Level", parentId: "hall" },
      { id: "cup", name: "Central utility plant", rank: "Hall", parentId: null },
    ],
    members: [
      { id: "ada", sub: ada.sub, email: ada.email, name: "Ada", role: "admin" },
      { id: "sam", sub: viewer.sub, email: viewer.email, name: "Sam", role: "viewer" },
    ],
    trades: ["Electrical"],
    companies: ["Northline"],
    questions: [],
    datasets: [],
    draft: null,
  };
}

function draft(rows: string[][], headers: string[]): ImportDraft {
  return {
    datasetName: "Punch",
    preset: "",
    fileName: "punch_2026-02-03.csv",
    sheetName: "CSV",
    exportDate: "2026-02-03",
    dateOrder: "mdy",
    headers,
    rows,
    columns: columnsFor(headers, null),
    valuesConfirmed: false,
    places: [],
    statuses: [],
    trades: [],
    companies: [],
  };
}

test("a csv keeps every column, and a person column is not a company", () => {
  const table = readTable(
    "list.csv",
    Buffer.from('Item #,Title,Status,Location,Assignee,Discipline\n"1182","Missing, labels",Open,Hall B > Level 2,A. Ruiz,Electrical\n'),
    "mdy",
  );
  assert.equal("code" in table, false);
  if ("code" in table) return;
  assert.equal(table.rows.length, 1);
  assert.equal(table.rows[0][1], "Missing, labels");
  const columns = columnsFor(table.headers, null);
  assert.equal(columns.find((column) => column.header === "Assignee")?.use, "ball");
  assert.equal(columns.find((column) => column.header === "Discipline")?.use, "");
  assert.equal(columns.find((column) => column.header === "Item #")?.use, "number");
  const sentences = [
    noticeText({ n: "need-choice" }),
    noticeText({ n: "need-number" }),
    noticeText({ n: "dup-use", name: "Item number" }),
    ...reviewLines(reviewImport(job(), draft(table.rows, table.headers), null)),
  ];
  for (const sentence of sentences) {
    for (const word of banned) assert.equal(sentence.toLowerCase().includes(word), false, sentence);
  }
});

test("identical numbers collapse, and a disagreement stays unknown", () => {
  const project = job();
  const file = draft(
    [
      ["1", "Same", "Open", "Hall B > Level 2", "Electrical", "Northline"],
      ["1", "Same", "Open", "Hall B > Level 2", "Electrical", "Northline"],
      ["2", "One", "Open", "CUP", "Electrical", "Northline"],
      ["2", "Two", "Closed", "Hall B > Mezz", "Electrical", "Northline"],
      ["3", "Only", "Open", "Hall B > Mezz", "Electrical", "Northline"],
    ],
    ["#", "Title", "Status", "Location", "Trade", "Company"],
  );
  const review = reviewImport(project, file, null);
  assert.equal(review.items, 3);
  const agreed = review.records.find((record) => record.key === "1");
  assert.equal(agreed?.originals.length, 1);
  assert.equal(agreed?.placeId, "level");
  assert.equal(agreed?.meaning, "open");
  assert.equal(agreed?.trade, "Electrical");
  assert.equal(agreed?.company, "Northline");
  const split = review.records.find((record) => record.key === "2");
  assert.equal(split?.title, "");
  assert.equal(split?.meaning, "unknown");
  assert.equal(split?.conflicts.includes("Title"), true);
  assert.equal(split?.conflicts.includes("Status"), true);
  assert.equal(split?.conflicts.includes("Location"), true);
  assert.equal(split?.originals.length, 2);
  assert.equal(review.records.find((record) => record.key === "3")?.placeId, null);
  assert.equal(review.locationMiss, 1);
});

test("a missing status blocks the file, and an older export is called out", () => {
  const columns = columnsFor(["Title", "Location"], null);
  const gate = columnGate(columns);
  assert.equal(gate.ok, false);
  if (!gate.ok) assert.equal(gate.code, "need-number");
  const project = job();
  const file = draft([["1", "Open", "Hall B"]], ["#", "Status", "Location"]);
  project.datasets.push({
    id: "set",
    name: "Punch",
    preset: "",
    dateOrder: "mdy",
    columns: file.columns.map((column) => ({ header: column.header, use: column.use === "" ? "skip" : column.use })),
    places: [],
    statuses: [],
    trades: [],
    companies: [],
    versions: [
      {
        id: "old",
        exportDate: "2026-03-01",
        acceptedAt: "2026-03-02T00:00:00.000Z",
        acceptedBy: "Ada",
        fileName: "later.csv",
        label: "",
        current: true,
        records: [],
      },
    ],
  });
  const review = reviewImport(project, file, project.datasets[0]);
  assert.equal(review.olderThan, "2026-03-01");
  assert.match(reviewLines(review).join(" "), /older than the current one/);
  assert.equal(parseStoredDate("02/31/2026", "mdy"), null);
  assert.equal(parseStoredDate("31/01/2026", "dmy"), "2026-01-31");
  assert.equal(parseStoredDate("10/28/26", "mdy"), "2026-10-28");
  assert.equal(parseStoredDate("28/10/26", "dmy"), "2026-10-28");
  assert.equal(parseStoredDate("28/10/26", "mdy"), null);
});

test("an excel sheet reads shared text and a date, and a viewer cannot accept it", async () => {
  const table = readTable("punch_2026-02-03.xlsx", sampleWorkbook(), "mdy");
  assert.equal("code" in table, false);
  if ("code" in table) return;
  assert.deepEqual(table.headers, ["Item #", "Status"]);
  assert.deepEqual(table.rows, [["7", "1900-01-01"]]);
  const store = await import("../lib/store");
  await onCustomer(ada);
  const created = (await store.createProjectRecord("production", {
    name: "Ada job",
    structureId: "hall",
    copyFromId: "",
    person: ada,
  }));
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const file = draft(table.rows, table.headers);
  file.columns = columnsFor(table.headers, null);
  const started = (await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, file));
  assert.equal(started.ok, true);
  assert.equal((await store.acceptImport("production", viewer, created.id)).ok, false);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const project = (await store.projectFor("production", created.id, ada));
  const version = project?.datasets[0]?.versions[0];
  assert.equal(version?.current, true);
  assert.equal(version?.records[0]?.key, "7");
  assert.equal(version?.records[0]?.originals[0]?.["Item #"], "7");
  const again = (await keepOldImport(ada, created.id), await store.beginImport("production", ada, created.id, { ...file, exportDate: "2026-02-03" }));
  assert.equal(again.ok, true);
  assert.equal((await store.acceptImport("production", ada, created.id)).ok, true);
  const replaced = (await store.projectFor("production", created.id, ada));
  assert.equal(replaced?.datasets[0]?.versions.length, 1);
});

function sampleWorkbook() {
  const sheet = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" s="1"><v>1</v></c></row>
</sheetData></worksheet>`;
  const shared = `<?xml version="1.0"?><sst><si><t>Item #</t></si><si><t>Status</t></si><si><t>7</t></si></sst>`;
  const styles = `<?xml version="1.0"?><styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`;
  const workbook = `<?xml version="1.0"?><workbook><sheets><sheet name="Punch" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const rels = `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`;
  return zip({
    "xl/workbook.xml": workbook,
    "xl/_rels/workbook.xml.rels": rels,
    "xl/sharedStrings.xml": shared,
    "xl/styles.xml": styles,
    "xl/worksheets/sheet1.xml": sheet,
  });
}

function zip(files: Record<string, string>) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    const compressed = deflateRawSync(data);
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(Buffer.concat([local, nameBuf, compressed]));
    centrals.push(Buffer.concat([central, nameBuf]));
    offset += local.length + nameBuf.length + compressed.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}
