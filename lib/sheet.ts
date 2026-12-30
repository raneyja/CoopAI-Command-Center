import { inflateRawSync } from "node:zlib";
import { readP6 } from "./p6";
import type { DateOrder } from "./types";

// Excel date cells are stored as YYYY-MM-DD so a later change of date order does not reread them.

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_ROWS = 25000;
const MAX_COLUMNS = 200;

export type Table = { sheetName: string; headers: string[]; rows: string[][]; exportDate?: string };

export function readTable(
  fileName: string,
  bytes: Buffer,
  order: DateOrder,
  sheetName = "",
): Table | { ok: false; code: string } {
  if (bytes.length === 0) return { ok: false, code: "empty-file" };
  if (bytes.length > MAX_BYTES) return { ok: false, code: "big-file" };
  const lower = fileName.toLowerCase();
  try {
    if (lower.endsWith(".csv")) return limit(parseCsv(bytes.toString("utf8")));
    if (lower.endsWith(".xlsx")) return limit(parseXlsx(bytes, sheetName));
    if (lower.endsWith(".xer") || lower.endsWith(".xml")) {
      const table = readP6(fileName, bytes);
      if ("code" in table) return table;
      return limit(table);
    }
  } catch {
    return { ok: false, code: "bad-file" };
  }
  return { ok: false, code: "bad-file" };
}

export function dateFromFileName(fileName: string, order: DateOrder) {
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(fileName);
  if (iso && calendar(iso[1], iso[2], iso[3])) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const packed = /(?<!\d)(\d{4})(\d{2})(\d{2})(?!\d)/.exec(fileName);
  if (packed && calendar(packed[1], packed[2], packed[3])) return `${packed[1]}-${packed[2]}-${packed[3]}`;
  const parts = /(?<!\d)(\d{1,2})[-_.](\d{1,2})[-_.](\d{2}|\d{4})(?!\d)/.exec(fileName);
  if (!parts) return "";
  const year = parts[3].length === 2 ? `20${parts[3]}` : parts[3];
  const month = order === "mdy" ? parts[1] : parts[2];
  const day = order === "mdy" ? parts[2] : parts[1];
  return calendar(year, month, day) ? padDate(year, month, day) : "";
}

function limit(table: Table): Table | { ok: false; code: string } {
  if (table.headers.length === 0) return { ok: false, code: "empty-file" };
  if (table.headers.length > MAX_COLUMNS) return { ok: false, code: "too-many-columns" };
  if (table.rows.length === 0) return { ok: false, code: "empty-file" };
  if (table.rows.length > MAX_ROWS) return { ok: false, code: "too-many-rows" };
  return table;
}

export function parseCsv(text: string): Table {
  const src = text.replace(/^\uFEFF/, "");
  const grid: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const char = src[i];
    if (quoted) {
      if (char === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      grid.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") cell += char;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    grid.push(row);
  }
  return gridToTable("CSV", grid);
}

function parseXlsx(bytes: Buffer, preferred = ""): Table {
  const files = unzip(bytes);
  const workbook = text(files, "xl/workbook.xml");
  const rels = text(files, "xl/_rels/workbook.xml.rels");
  const sheet = chosenSheet(workbook, rels, preferred);
  const shared = sharedStrings(text(files, "xl/sharedStrings.xml"));
  const dates = dateStyles(text(files, "xl/styles.xml"));
  const grid = sheetGrid(text(files, sheet.path), shared, dates);
  return gridToTable(sheet.name, grid);
}

function gridToTable(sheetName: string, grid: string[][]): Table {
  const headerRow = grid.findIndex((row) => row.some((cell) => cell.trim()));
  if (headerRow < 0) return { sheetName, headers: [], rows: [] };
  const width = grid.reduce((max, row) => Math.max(max, row.length), 0);
  const headers = uniqueHeaders(pad(grid[headerRow], width));
  const rows = grid
    .slice(headerRow + 1)
    .map((row) => pad(row, headers.length))
    .filter((row) => row.some((cell) => cell.trim()));
  return { sheetName, headers, rows };
}

function uniqueHeaders(cells: string[]) {
  const seen = new Map<string, number>();
  return cells.map((cell, index) => {
    const base = cell.replace(/\s+/g, " ").trim() || `Column ${index + 1}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

function pad(row: string[], width: number) {
  const next = row.slice(0, width);
  while (next.length < width) next.push("");
  return next;
}

function chosenSheet(workbook: string, rels: string, preferred: string) {
  const sheets = [...workbook.matchAll(/<sheet\b([^>]*)\/?>/g)].map((match) => {
    const attrs = match[1];
    return {
      name: decodeXml(/name="([^"]*)"/.exec(attrs)?.[1] ?? "Sheet"),
      id: /r:id="([^"]+)"/.exec(attrs)?.[1] ?? "",
    };
  });
  const sheet =
    sheets.find((item) => preferred && item.name.toLowerCase() === preferred.toLowerCase()) ?? sheets[0];
  const name = sheet?.name ?? "Sheet";
  const id = sheet?.id ?? "";
  const rel = new RegExp(`Id="${id}"[^>]*Target="([^"]+)"`).exec(rels);
  const target = rel?.[1] ?? "worksheets/sheet1.xml";
  const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\.\//, "")}`;
  return { name, path };
}

function sharedStrings(xml: string) {
  if (!xml) return [];
  const items: string[] = [];
  for (const block of xml.split("<si")) {
    if (!block.includes("<t")) continue;
    const parts = [...block.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1]));
    items.push(parts.join(""));
  }
  return items;
}

function dateStyles(xml: string) {
  const custom = new Map<number, boolean>();
  for (const match of xml.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)) {
    custom.set(Number(match[1]), isDateFormat(match[2]));
  }
  const flags: boolean[] = [];
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? "";
  for (const xf of xfs.matchAll(/<xf\b([^>]*)\/>/g)) {
    const id = Number(/numFmtId="(\d+)"/.exec(xf[1])?.[1] ?? "0");
    flags.push(custom.get(id) ?? builtinDate(id));
  }
  return flags;
}

function builtinDate(id: number) {
  return (id >= 14 && id <= 22) || (id >= 45 && id <= 47);
}

function isDateFormat(code: string) {
  const plain = code.replace(/"[^"]*"/g, "");
  return /[yd]/i.test(plain) && !plain.includes("%");
}

function sheetGrid(xml: string, shared: string[], dates: boolean[]) {
  const grid: string[][] = [];
  for (const block of xml.split("<row")) {
    const rowMatch = /\br="(\d+)"/.exec(block);
    if (!rowMatch) continue;
    const rowNumber = Number(rowMatch[1]);
    const line: string[] = [];
    for (const cell of block.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const ref = /\br="([A-Z]+)\d+"/.exec(cell[1]);
      const index = ref ? columnIndex(ref[1]) : line.length;
      line[index] = cellText(cell[1], cell[2], shared, dates);
    }
    grid[rowNumber - 1] = line.map((cell) => cell ?? "");
  }
  return grid.filter((row) => row !== undefined);
}

function cellText(attrs: string, body: string, shared: string[], dates: boolean[]) {
  const kind = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? "";
  const style = Number(/\bs="(\d+)"/.exec(attrs)?.[1] ?? "0");
  if (kind === "inlineStr") {
    return [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1])).join("");
  }
  const value = decodeXml(/<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "");
  if (kind === "s") return shared[Number(value)] ?? "";
  if (kind === "b") return value === "1" ? "TRUE" : "FALSE";
  if (kind === "str") return value;
  if (value && dates[style] && /^-?\d+(\.\d+)?$/.test(value)) return serialDate(Number(value));
  return value;
}

function serialDate(serial: number) {
  const whole = Math.floor(serial);
  const days = whole > 59 ? whole - 1 : whole;
  const date = new Date(Date.UTC(1899, 11, 31) + days * 86400000);
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function columnIndex(letters: string) {
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function unzip(bytes: Buffer) {
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error("zip");
  const count = bytes.readUInt16LE(end + 10);
  let offset = bytes.readUInt32LE(end + 16);
  const files = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    if (bytes.readUInt32LE(offset) !== 0x02014b50) throw new Error("zip");
    const method = bytes.readUInt16LE(offset + 10);
    const size = bytes.readUInt32LE(offset + 20);
    const nameLen = bytes.readUInt16LE(offset + 28);
    const extraLen = bytes.readUInt16LE(offset + 30);
    const commentLen = bytes.readUInt16LE(offset + 32);
    const local = bytes.readUInt32LE(offset + 42);
    const name = bytes.subarray(offset + 46, offset + 46 + nameLen).toString("utf8");
    const localName = bytes.readUInt16LE(local + 26);
    const localExtra = bytes.readUInt16LE(local + 28);
    const start = local + 30 + localName + localExtra;
    const compressed = bytes.subarray(start, start + size);
    files.set(name, method === 0 ? Buffer.from(compressed) : inflateRawSync(compressed));
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

function text(files: Map<string, Buffer>, path: string) {
  return files.get(path)?.toString("utf8") ?? "";
}

function decodeXml(value: string) {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&");
}

function calendar(year: string, month: string, day: string) {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!Number.isInteger(y) || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function padDate(year: string, month: string, day: string) {
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}
