// First: no `eval` probe in the browser under the CSP (see the file).
import "@/lib/zod-config";
import { z } from "zod";
import { COLLECTION_NAMES, type CollectionName, type Collections } from "@/domain/types";
import { allDataTables, getDb, table, type DirtyRow } from "./db";

/** Export file format. Bump `EXPORT_VERSION` (and migrate in `importAll`) on breaking changes. */
export const EXPORT_FORMAT = "credo-export";
export const EXPORT_VERSION = 1;

export interface ExportEnvelope {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: number;
  collections: { [K in CollectionName]: Collections[K][] };
}

export interface ImportResult {
  mode: "merge" | "replace";
  /** Records written per collection. */
  written: Partial<Record<CollectionName, number>>;
  total: number;
}

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

const recordSchema = z.looseObject({
  id: z.string().min(1),
  createdAt: z.number().finite(),
  updatedAt: z.number().finite(),
  deletedAt: z.number().finite().nullish(),
});

const envelopeSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(EXPORT_VERSION),
  exportedAt: z.number(),
  collections: z.object(
    Object.fromEntries(COLLECTION_NAMES.map((name) => [name, z.array(recordSchema).optional()])),
  ),
});

/**
 * Snapshot every collection as a JSON-serialisable object. Soft-deleted records are left out
 * unless `includeDeleted` is set.
 */
export async function exportAll(options: { includeDeleted?: boolean } = {}): Promise<ExportEnvelope> {
  const collections = {} as ExportEnvelope["collections"];
  for (const name of COLLECTION_NAMES) {
    const rows = await table(name).toArray();
    (collections as Record<string, unknown[]>)[name] = options.includeDeleted
      ? rows
      : rows.filter((r) => r.deletedAt === null || r.deletedAt === undefined);
  }
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: Date.now(), collections };
}

/** `exportAll()` as a pretty-printed JSON string (for a download). */
export async function exportAllAsJson(): Promise<string> {
  return JSON.stringify(await exportAll(), null, 2);
}

async function readInput(file: Blob | string | unknown): Promise<unknown> {
  if (typeof Blob !== "undefined" && file instanceof Blob) {
    return parseJson(await file.text());
  }
  if (typeof file === "string") return parseJson(file);
  return file;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ImportError("This file is not valid JSON.");
  }
}

/**
 * Import an export file (a `File`/`Blob`, a JSON string, or an already-parsed object).
 *
 * - `replace`: wipes all local data first, then writes every record.
 * - `merge`: keeps local data; an imported record wins only if it is newer (`updatedAt`).
 *
 * Imported records are marked dirty so they sync. Throws `ImportError` on an invalid file;
 * nothing is written in that case.
 */
export async function importAll(
  file: Blob | string | unknown,
  mode: "merge" | "replace",
): Promise<ImportResult> {
  const raw = await readInput(file);
  const parsed = envelopeSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? ` (at ${issue.path.join(".")})` : "";
    throw new ImportError(`This is not a Credo export file${where}.`);
  }
  const incoming = parsed.data.collections as Partial<Record<CollectionName, Array<{ id: string; updatedAt: number }>>>;

  const db = getDb();
  const written: ImportResult["written"] = {};
  let total = 0;

  await db.transaction("rw", allDataTables(), async () => {
    if (mode === "replace") {
      await Promise.all(allDataTables().map((t) => t.clear()));
    }
    for (const name of COLLECTION_NAMES) {
      const records = incoming[name];
      if (!records || records.length === 0) continue;
      const t = table(name);
      let winners = records;
      if (mode === "merge") {
        const locals = await t.bulkGet(records.map((r) => r.id));
        winners = records.filter((r, i) => {
          const local = locals[i];
          return !local || r.updatedAt > local.updatedAt;
        });
      }
      if (winners.length === 0) continue;
      await t.bulkPut(winners as unknown as Collections[typeof name][]);
      const dirtyRows: DirtyRow[] = winners.map((r) => ({
        collection: name,
        id: r.id,
        updatedAt: r.updatedAt,
      }));
      await db.dirty.bulkPut(dirtyRows);
      written[name] = winners.length;
      total += winners.length;
    }
  });

  return { mode, written, total };
}

/** Delete every local record, the dirty queue and all meta (sync cursor, device id). */
export async function wipeAll(): Promise<void> {
  const db = getDb();
  await db.transaction("rw", [...allDataTables(), db.meta], async () => {
    await Promise.all([...allDataTables(), db.meta].map((t) => t.clear()));
  });
}
