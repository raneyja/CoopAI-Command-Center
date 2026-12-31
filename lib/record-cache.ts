import type { ImportRecord } from "./types";

type Entry = { stamp: string; records: ImportRecord[] };

/** A least-recently-used cache of stored records. Callers check permission before reading it. */
export class RecordCache {
  private entries = new Map<string, Entry>();
  private size = 0;

  constructor(private limit: number) {}

  get(stage: string, versionId: string, stamp: string) {
    const key = `${stage}\u0000${versionId}`;
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.drop(stage, versionId);
    if (entry.stamp !== stamp) return undefined;
    this.entries.set(key, entry);
    this.size += weight(entry.records);
    return entry.records;
  }

  set(stage: string, versionId: string, stamp: string, records: ImportRecord[]) {
    this.drop(stage, versionId);
    if (weight(records) > this.limit) return;
    this.entries.set(`${stage}\u0000${versionId}`, { stamp, records });
    this.size += weight(records);
    for (const [key, entry] of this.entries) {
      if (this.size <= this.limit) break;
      this.entries.delete(key);
      this.size -= weight(entry.records);
    }
  }

  drop(stage: string, versionId: string) {
    const key = `${stage}\u0000${versionId}`;
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.size -= weight(entry.records);
  }
}

const weight = (records: ImportRecord[]) => Math.max(1, records.length);

const shared = globalThis as unknown as { recordCache?: RecordCache };
export const recordCache = (shared.recordCache ??= new RecordCache(150_000));
