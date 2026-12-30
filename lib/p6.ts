import { parseStoredDate } from "./import";
import type { Table } from "./sheet";

export const P6_HEADERS = [
  "Activity ID",
  "Activity name",
  "Status",
  "WBS",
  "Discipline",
  "Contractor",
  "Start",
  "Finish",
  "Actual finish",
  "Baseline finish",
  "Percent complete",
  "Total float",
  "Critical",
  "Data date",
  "Scheduled finish",
  "Planned start",
  "Planned finish",
] as const;

// Current date: actual when the work has happened, otherwise the current scheduled date, otherwise planned.
export function currentActivityDate(actual: string, current: string, planned: string) {
  return dateOnly(actual) || dateOnly(current) || dateOnly(planned);
}

type XerTable = { fields: string[]; rows: string[][] };

export function readP6(fileName: string, bytes: Buffer): Table | { ok: false; code: string } {
  const text = bytes.toString("utf8").replace(/^\uFEFF/, "");
  const lower = fileName.toLowerCase();
  try {
    if (lower.endsWith(".xer") || text.startsWith("ERMHDR")) return fromXer(text);
    if (lower.endsWith(".xml") || text.trimStart().startsWith("<")) return fromXml(text);
  } catch {
    return { ok: false, code: "bad-file" };
  }
  return { ok: false, code: "bad-file" };
}

function fromXer(text: string): Table | { ok: false; code: string } {
  const tables = parseXer(text);
  const tasks = tables.TASK;
  if (!tasks || tasks.rows.length === 0) return { ok: false, code: "empty-file" };
  const project = tables.PROJECT?.rows[0];
  const projectFields = indexOf(tables.PROJECT?.fields ?? []);
  const headerDate = dateOnly(text.split(/\r?\n/, 1)[0]?.split("\t")[2] ?? "");
  const dataDate =
    dateOnly(cell(project, projectFields, "last_recalc_date")) ||
    dateOnly(cell(project, projectFields, "apply_actuals_date")) ||
    headerDate;
  const scheduledFinish = dateOnly(cell(project, projectFields, "scd_end_date"));
  const wbs = wbsPaths(tables.PROJWBS);
  const resources = resourceNames(tables.RSRC);
  const disciplines = disciplineByTask(tables.UDFTYPE, tables.UDFVALUE);
  const assigned = assignmentByTask(tables.TASKRSRC);
  const fields = indexOf(tasks.fields);
  const rows = tasks.rows.map((row) => {
    const taskId = cell(row, fields, "task_id");
    const resourceId = cell(row, fields, "rsrc_id") || assigned.get(taskId) || "";
    const plannedStart = dateOnly(cell(row, fields, "target_start_date"));
    const plannedFinish = dateOnly(cell(row, fields, "target_end_date"));
    return [
      cell(row, fields, "task_code"),
      cell(row, fields, "task_name"),
      statusName(cell(row, fields, "status_code")),
      wbs.get(cell(row, fields, "wbs_id")) ?? "",
      disciplines.get(taskId) ?? "",
      resources.get(resourceId) ?? "",
      currentActivityDate(
        cell(row, fields, "act_start_date"),
        cell(row, fields, "early_start_date") || cell(row, fields, "restart_date"),
        plannedStart,
      ),
      currentActivityDate(
        cell(row, fields, "act_end_date"),
        cell(row, fields, "early_end_date") || cell(row, fields, "reend_date"),
        plannedFinish,
      ),
      dateOnly(cell(row, fields, "act_end_date")),
      dateOnly(cell(row, fields, "baseline_end_date") || cell(row, fields, "bl_target_end_date")),
      cell(row, fields, "phys_complete_pct") || cell(row, fields, "complete_pct"),
      cell(row, fields, "total_float_hr_cnt"),
      yesNo(cell(row, fields, "driving_path_flag")),
      dataDate,
      scheduledFinish,
      plannedStart,
      plannedFinish,
    ];
  });
  if (rows.some((row) => !row[0] || !row[1] || !row[2])) return { ok: false, code: "bad-file" };
  return { sheetName: "Schedule", headers: [...P6_HEADERS], rows, exportDate: dataDate };
}

function fromXml(text: string): Table | { ok: false; code: string } {
  const activities = blocks(text, "Activity");
  if (activities.length === 0) return { ok: false, code: "bad-file" };
  const project = blocks(text, "Project").find((block) => tag(block, "DataDate") || tag(block, "ScheduledFinishDate")) ?? "";
  const dataDate = dateOnly(tag(project, "DataDate"));
  const scheduledFinish = dateOnly(tag(project, "ScheduledFinishDate") || tag(project, "FinishDate"));
  const wbs = xmlWbs(text);
  const resources = xmlResources(text);
  const rows = activities.map((block) => {
    const id = tag(block, "Id");
    const name = tag(block, "Name");
    const status = statusName(tag(block, "Status"));
    if (!id || !name || !status) return null;
    const resourceId = tag(block, "PrimaryResourceObjectId");
    const plannedStart = dateOnly(tag(block, "PlannedStartDate"));
    const plannedFinish = dateOnly(tag(block, "PlannedFinishDate"));
    return [
      id,
      name,
      status,
      wbs.get(tag(block, "WBSObjectId")) ?? "",
      tag(block, "Discipline") || xmlDiscipline(block),
      resources.get(resourceId) ?? tag(block, "PrimaryResourceName"),
      currentActivityDate(
        tag(block, "ActualStartDate"),
        tag(block, "StartDate") || tag(block, "RemainingEarlyStartDate") || tag(block, "RemainingStartDate"),
        plannedStart,
      ),
      currentActivityDate(
        tag(block, "ActualFinishDate"),
        tag(block, "FinishDate") || tag(block, "RemainingEarlyFinishDate") || tag(block, "RemainingFinishDate"),
        plannedFinish,
      ),
      dateOnly(tag(block, "ActualFinishDate")),
      dateOnly(tag(block, "BaselineFinishDate") || tag(block, "BLFinishDate")),
      tag(block, "PhysicalPercentComplete") || tag(block, "PercentComplete"),
      tag(block, "TotalFloat") || tag(block, "TotalFloatHours"),
      yesNo(tag(block, "DrivingPathFlag") || tag(block, "IsCritical") || tag(block, "Critical")),
      dataDate,
      scheduledFinish,
      plannedStart,
      plannedFinish,
    ];
  });
  if (rows.some((row) => row === null)) return { ok: false, code: "bad-file" };
  return { sheetName: "Schedule", headers: [...P6_HEADERS], rows: rows as string[][], exportDate: dataDate };
}

function parseXer(text: string) {
  const tables: Record<string, XerTable> = {};
  let current = "";
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("%T\t")) {
      current = line.slice(3).trim();
      tables[current] = { fields: [], rows: [] };
    } else if (line.startsWith("%F\t") && current) {
      tables[current].fields = line.split("\t").slice(1);
    } else if (line.startsWith("%R\t") && current) {
      tables[current].rows.push(line.split("\t").slice(1));
    }
  }
  return tables;
}

function wbsPaths(table: XerTable | undefined) {
  const paths = new Map<string, string>();
  if (!table) return paths;
  const fields = indexOf(table.fields);
  const nodes = new Map(table.rows.map((row) => [cell(row, fields, "wbs_id"), row]));
  for (const id of nodes.keys()) {
    const names: string[] = [];
    const seen = new Set<string>();
    let current = id;
    while (current && nodes.has(current) && !seen.has(current)) {
      seen.add(current);
      const row = nodes.get(current)!;
      if (cell(row, fields, "proj_node_flag") !== "Y") names.push(cell(row, fields, "wbs_name"));
      current = cell(row, fields, "parent_wbs_id");
    }
    paths.set(id, names.reverse().filter(Boolean).join(" / "));
  }
  return paths;
}

function resourceNames(table: XerTable | undefined) {
  const names = new Map<string, string>();
  if (!table) return names;
  const fields = indexOf(table.fields);
  for (const row of table.rows) names.set(cell(row, fields, "rsrc_id"), cell(row, fields, "rsrc_name"));
  return names;
}

function disciplineByTask(types: XerTable | undefined, values: XerTable | undefined) {
  const found = new Map<string, string>();
  if (!types || !values) return found;
  const typeFields = indexOf(types.fields);
  const disciplineIds = new Set(
    types.rows
      .filter((row) => /discipline|trade/i.test(cell(row, typeFields, "udf_type_label") || cell(row, typeFields, "udf_type_name")))
      .map((row) => cell(row, typeFields, "udf_type_id")),
  );
  const valueFields = indexOf(values.fields);
  for (const row of values.rows) {
    if (!disciplineIds.has(cell(row, valueFields, "udf_type_id"))) continue;
    const text = cell(row, valueFields, "udf_text");
    if (text) found.set(cell(row, valueFields, "fk_id"), text);
  }
  return found;
}

function assignmentByTask(table: XerTable | undefined) {
  const found = new Map<string, string>();
  if (!table) return found;
  const fields = indexOf(table.fields);
  for (const row of table.rows) {
    const taskId = cell(row, fields, "task_id");
    if (!found.has(taskId)) found.set(taskId, cell(row, fields, "rsrc_id"));
  }
  return found;
}

function xmlWbs(text: string) {
  const nodes = new Map<string, { name: string; parent: string }>();
  for (const block of blocks(text, "WBS")) {
    const id = tag(block, "ObjectId");
    if (id) nodes.set(id, { name: tag(block, "Name"), parent: tag(block, "ParentObjectId") });
  }
  const paths = new Map<string, string>();
  for (const id of nodes.keys()) {
    const names: string[] = [];
    const seen = new Set<string>();
    let current = id;
    while (current && nodes.has(current) && !seen.has(current)) {
      seen.add(current);
      const node = nodes.get(current)!;
      if (node.parent) names.push(node.name);
      current = node.parent;
    }
    paths.set(id, names.reverse().filter(Boolean).join(" / "));
  }
  return paths;
}

function xmlResources(text: string) {
  const names = new Map<string, string>();
  for (const block of blocks(text, "Resource")) {
    const id = tag(block, "ObjectId");
    const name = tag(block, "Name");
    if (id && name) names.set(id, name);
  }
  return names;
}

function xmlDiscipline(block: string) {
  const codes = blocks(block, "Code");
  for (const code of codes) {
    const type = tag(code, "CodeTypeName") || tag(code, "ActivityCodeTypeName");
    if (/discipline|trade/i.test(type)) return tag(code, "CodeValue") || tag(code, "Description");
  }
  return "";
}

function blocks(text: string, name: string) {
  const found: string[] = [];
  const open = new RegExp(`<(?:[\\w.]+:)?${name}(?:\\s[^>]*)?>`, "g");
  let match: RegExpExecArray | null;
  while ((match = open.exec(text))) {
    const close = new RegExp(`</(?:[\\w.]+:)?${name}>`, "g");
    close.lastIndex = match.index + match[0].length;
    const end = close.exec(text);
    if (!end) break;
    found.push(text.slice(match.index, end.index));
    open.lastIndex = end.index + end[0].length;
  }
  return found;
}

function tag(block: string, name: string) {
  const match = new RegExp(`<(?:[\\w.]+:)?${name}(?:\\s[^>]*)?>([^<]*)</(?:[\\w.]+:)?${name}>`).exec(block);
  return match?.[1]?.trim() ?? "";
}

function statusName(raw: string) {
  const key = raw.trim().toLowerCase().replace(/[_-]+/g, " ");
  if (key === "tk complete" || key === "complete" || key === "completed") return "Complete";
  if (key === "tk active" || key === "active" || key === "in progress") return "In progress";
  if (key === "tk notstart" || key === "not started" || key === "not start") return "Not started";
  return raw.trim();
}

function yesNo(raw: string) {
  const key = raw.trim().toLowerCase();
  if (!key) return "";
  if (key === "y" || key === "yes" || key === "true" || key === "1") return "Yes";
  if (key === "n" || key === "no" || key === "false" || key === "0") return "No";
  return raw.trim();
}

function dateOnly(raw: string) {
  return parseStoredDate(raw, "mdy") ?? "";
}

function indexOf(fields: string[]) {
  return new Map(fields.map((field, index) => [field, index]));
}

function cell(row: string[] | undefined, fields: Map<string, number>, name: string) {
  if (!row) return "";
  const at = fields.get(name);
  if (at === undefined) return "";
  return (row[at] ?? "").trim();
}
