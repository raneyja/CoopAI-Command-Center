import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { plainAnswer } from "../lib/answer-types";
import { columnsFor } from "../lib/import";
import { RecordCache } from "../lib/record-cache";
import type { ImportDraft, ImportRecord, Person } from "../lib/types";
import { keepOldImport } from "./keep-old-import";

process.env.COOPAI_PGLITE = path.join(mkdtempSync(path.join(tmpdir(), "coopai-pg-")), "pglite");
delete process.env.COOPAI_STORE;
delete process.env.COOPAI_SIGNIN;
delete process.env.DATABASE_URL;

const ada: Person = { sub: "user:ada", email: "ada@example.com", name: "Ada" };
const sam: Person = { sub: "user:sam", email: "sam@example.com", name: "Sam" };
const zed: Person = { sub: "user:zed", email: "zed@example.com", name: "Zed" };
const S = "production" as const;
const MAX_TRIPS = 5;

function draft(date: string, keys: string[]): ImportDraft {
  const headers = ["#", "Title", "Status", "Due Date", "Date Created"];
  return {
    datasetName: "Punch", preset: "procore-punch", fileName: `p_${date}.csv`, sheetName: "CSV", exportDate: date, dateOrder: "mdy",
    headers, rows: keys.map((k) => [k, "Valve", "Work Required", "11/01/2026", "10/01/2026"]),
    columns: columnsFor(headers, null, "procore-punch"), valuesConfirmed: false, places: [], statuses: [], trades: [], companies: [],
  };
}

let ready: Promise<{ id: string; other: string; chat: string }> | undefined;
async function setup() {
  const store = await import("../lib/store");
  const db = await import("../lib/db");
  const { inRequest } = await import("../lib/request-scope");
  const { onCustomer, onOwnCustomer, addStandard } = await import("./on-customer");
  ready ??= (async () => {
    await onCustomer(ada);
    await store.ensureFounder(S, ada);
    await onOwnCustomer(zed);
    const make = async (person: Person, name: string) => {
      const made = await store.createProjectRecord(S, { name, structureId: "hall", copyFromId: "", person });
      assert.ok(made.ok);
      return made.id;
    };
    const id = await make(ada, "North");
    const other = await make(zed, "South");
    for (const [person, pid, date, keys] of [[ada, id, "2026-11-10", ["A-1"]], [ada, id, "2026-11-20", ["A-1", "A-2"]], [ada, id, "2026-11-30", ["A-1", "A-2", "A-3"]], [zed, other, "2026-11-30", ["Z-1"]]] as const) {
      assert.ok((await keepOldImport(person, pid), await store.beginImport(S, person, pid, draft(date, [...keys]))).ok);
      assert.ok((await store.acceptImport(S, person, pid)).ok);
    }
    await addStandard(ada, sam, id);
    const chat = await store.writeTurn(S, ada, { chatId: "", projectId: id, question: "How many?", answer: plainAnswer("How many?", "3."), prior: [] });
    await store.noteSignIn(S, ada);
    await store.noteSignIn(S, sam);
    return { id, other, chat };
  })();
  const measure = async (run: () => Promise<unknown>) => {
    const seen: string[] = [];
    db.observeQueries((q) => seen.push(q.trim()));
    try {
      await inRequest(run);
    } finally {
      db.observeQueries(undefined);
    }
    return { seen, writes: seen.filter((q) => !/^select/i.test(q)) };
  };
  return { store, db, inRequest, measure, ...(await ready) };
}

test("an ordinary page view makes no writes and few round trips", async () => {
  const { store, measure, id, chat } = await setup();
  const rail = () => Promise.all([store.subscriptionLock(S, ada), store.projectShell(S, id, ada), store.roleForProject(S, ada, id), store.listProjectShells(S, ada), store.listChats(S, ada, id), store.customerSeat(S, ada)]);
  const pages: Record<string, () => Promise<unknown>> = {
    home: async () => {
      await store.ensureFounder(S, ada);
      await store.inviteOnly(S, ada);
      await Promise.all([store.listProjectShells(S, ada), store.listChats(S, ada, ""), store.portfolioDashboards(S, ada), store.canCreateProject(S, ada)]);
    },
    chat: async () => {
      await rail();
      await Promise.all([store.readChat(S, ada, chat), store.projectDashboards(S, ada, id)]);
    },
    dashboard: async () => {
      await rail();
      await store.projectFor(S, id, ada, store.currentRows);
    },
    people: () => store.customerPeople(S, ada),
    log: () => store.customerLog(S, ada),
  };
  for (const [name, page] of Object.entries(pages)) {
    const { seen, writes } = await measure(async () => {
      await store.noteSignIn(S, ada);
      await page();
    });
    assert.deepEqual(writes, [], name);
    assert.ok(seen.length <= MAX_TRIPS, `${name} made ${seen.length} round trips`);
    assert.equal(seen.filter((q) => q.includes("from app_store")).length, 1, name);
  }
  const titles = await measure(() => store.listChats(S, ada, id));
  assert.ok(titles.seen.some((q) => q.startsWith("select id, title")));
});

test("unchanged updates take no lock and only changed accounts are written", async () => {
  const { store, measure } = await setup();
  const same = await measure(async () => {
    await store.ensureFounder(S, ada);
    await store.prepareCustomerAccounts(S);
  });
  assert.deepEqual(same.writes, []);
  const added = await measure(() => store.addOperatorRecord(S, ada, { name: "Lee", email: "lee@example.com" }));
  assert.equal(added.writes.filter((q) => q.startsWith("insert into coopai_accounts")).length, 1);
  assert.equal(added.seen.some((q) => /create table/i.test(q)), false);
});

test("saving a turn leaves the shared document alone", async () => {
  const { store, measure, id, chat } = await setup();
  const second = await store.writeTurn(S, ada, { chatId: "", projectId: id, question: "Second", answer: plainAnswer("Second", "ok"), prior: [] });
  const { seen } = await measure(() => store.writeTurn(S, ada, { chatId: chat, projectId: id, question: "Again", answer: plainAnswer("Again", "ok"), prior: [] }));
  assert.equal(seen.some((q) => q.startsWith("update app_store")), false);
  assert.deepEqual((await store.listChats(S, ada, id)).map((c) => c.id), [chat, second]);
  assert.equal((await store.readChat(S, ada, chat))?.turns.length, 2);
  assert.equal(await store.readChat(S, zed, chat), null);
});

test("chats and audit lines survive the migration out of the shared document", async () => {
  const { store, db, id } = await setup();
  const seat = (await store.customerSeat(S, ada))!;
  const turns = [{ question: "  ", answer: plainAnswer("", "x"), image: "data:image/png;base64,AA" }, { question: "Old   question", answer: plainAnswer("Old question", "kept") }];
  const legacy = [
    { id: "newer", projectId: id, owner: ada.sub, customerId: seat.id, turns },
    { id: "older", projectId: id, owner: ada.sub, turns: [{ question: "First", answer: plainAnswer("First", "y") }] },
  ];
  const line = { id: "l1", customerId: seat.id, at: new Date().toISOString(), who: "Ada", what: "Legacy line", actorId: ada.sub, action: "other" };
  const plant = async (chats: unknown[], audit: unknown[]) => {
    const [row] = await db.sql<{ document: Record<string, unknown> }>("select document from app_store where stage = $1", [S]);
    await db.sql("update app_store set document = $2::jsonb where stage = $1", [S, JSON.stringify({ ...row!.document, chats, audit })]);
  };
  await plant(legacy, [line]);
  const local = await (globalThis as unknown as { dbLocal: Promise<{ exec: (q: string) => Promise<unknown> }> }).dbLocal;
  await local.exec(readFileSync("migrations/006_split_store.sql", "utf8"));
  const [after] = await db.sql<{ document: Record<string, unknown> }>("select document from app_store where stage = $1", [S]);
  assert.equal("chats" in after!.document || "audit" in after!.document, false);
  assert.deepEqual((await store.listChats(S, ada, id)).slice(0, 2), [{ id: "newer", title: "Old question" }, { id: "older", title: "First" }]);
  assert.deepEqual(await store.readChat(S, ada, "newer"), legacy[0]);
  assert.deepEqual(await store.readChat(S, ada, "older"), { ...legacy[1], customerId: seat.id });
  assert.ok((await store.customerLog(S, ada))!.lines.some((l) => l.what === "Legacy line"));

  // Anything an older server left behind during a deploy is moved too.
  await plant([{ id: "late", projectId: "", owner: ada.sub, turns: [{ question: "Late", answer: plainAnswer("Late", "z") }] }], []);
  assert.deepEqual(await store.listChats(S, ada, ""), [{ id: "late", title: "Late" }]);
});

test("only needed versions load, history stays available, and rewrites refresh the cache", async () => {
  const { store, measure, id, other } = await setup();
  const project = (await store.projectFor(S, id, ada, store.currentRows))!;
  assert.deepEqual(project.datasets[0]!.versions.map((v) => v.records.length), [0, 0, 3]);
  const warm = await measure(() => store.projectFor(S, id, ada, store.currentRows));
  assert.equal(warm.seen.some((q) => q.includes("app_records")), false);

  const { refreshChart } = await import("../lib/chat/charts");
  const trend = await refreshChart([project], { id: "t", title: "t", question: "q", calls: [{ name: "query_records", args: { sources: ["procore-punch"], trend: true } }] }, { loadHistory: () => store.loadHistory(S, ada, [project]) });
  assert.deepEqual(trend.line.map((p) => p.count), [1, 2, 3]);

  assert.ok((await keepOldImport(ada, id), await store.beginImport(S, ada, id, draft("2026-11-30", ["A-9"]))).ok);
  assert.ok((await store.acceptImport(S, ada, id)).ok);
  const fresh = (await store.projectFor(S, id, ada, store.currentRows))!;
  assert.deepEqual(fresh.datasets[0]!.versions.find((v) => v.current)!.records.map((r) => r.key), ["A-9"]);

  assert.ok(await store.projectFor(S, other, zed));
  assert.equal(await store.projectFor(S, other, ada), null);
  assert.deepEqual((await store.listProjects(S, zed)).map((p) => p.id), [other]);
});

test("a removed member loses access on the next request with a warm cache", async () => {
  const { store, db, inRequest, id } = await setup();
  const held = await inRequest(() => store.projectFor(S, id, sam, store.currentRows));
  assert.ok(held);
  // Removed by another server instance, so nothing in this process is told.
  const [row] = await db.sql<{ document: { customers: { people: { email: string }[] }[] } }>("select document from app_store where stage = $1", [S]);
  for (const c of row!.document.customers) c.people = c.people.filter((p) => p.email !== sam.email);
  await db.sql("update app_store set document = $2::jsonb where stage = $1", [S, JSON.stringify(row!.document)]);
  await inRequest(async () => {
    assert.equal(await store.projectFor(S, id, sam, store.currentRows), null);
    assert.deepEqual(await store.listProjects(S, sam), []);
    assert.equal(await store.loadHistory(S, sam, [held!]), false);
  });
});

test("the record cache is bounded and keyed by stage", () => {
  const cache = new RecordCache(3);
  const rows = (n: number) => Array.from({ length: n }, () => ({}) as ImportRecord);
  cache.set("production", "a", "1", rows(2));
  assert.equal(cache.get("preview", "a", "1"), undefined);
  cache.set("production", "b", "1", rows(2));
  assert.equal(cache.get("production", "a", "1"), undefined);
  assert.ok(cache.get("production", "b", "1"));
  assert.equal(cache.get("production", "b", "2"), undefined);
});
