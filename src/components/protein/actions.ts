"use client";

/**
 * Protein writes, each with an Undo toast. Every write goes through the repository so it is
 * stamped and queued for sync. Deletes are soft; Undo revives the same record.
 */
import { toast } from "@/components/ui/toast";
import { create, get, newId, put, remove, update } from "@/data/repo";
import type { DayKey, ProteinEntry, ProteinPreset } from "@/domain/types";

export function formatGrams(g: number): string {
  return `${Math.round(g)} g`;
}

/** Restore a soft-deleted record by id (Undo for deletes). */
async function revive<C extends "proteinEntries" | "proteinPresets">(collection: C, id: string) {
  const record = await get(collection, id, { includeDeleted: true });
  if (record) await put(collection, { ...record, deletedAt: null });
}

export interface NewEntry {
  day: DayKey;
  loggedAt: number;
  grams: number;
  label?: string | null;
  sourceId?: string | null;
}

/**
 * Add an entry. The id is chosen here so the caller can show it optimistically before the write
 * lands; `onUndo` lets the caller drop that optimistic copy at once.
 */
export function addEntry(
  entry: NewEntry,
  opts: { onUndo?: (id: string) => void; quiet?: boolean } = {},
): {
  id: string;
  done: Promise<ProteinEntry>;
} {
  const id = newId();
  const grams = Math.round(entry.grams * 10) / 10;
  const done = create("proteinEntries", {
    id,
    day: entry.day,
    loggedAt: entry.loggedAt,
    grams,
    label: entry.label?.trim() ? entry.label.trim() : null,
    sourceId: entry.sourceId ?? null,
  });
  done.catch(() => toast({ title: "Could not save that entry", type: "error" }));
  if (!opts.quiet) {
    toast({
      title: `Added ${formatGrams(grams)}`,
      description: entry.label?.trim() || undefined,
      action: {
        label: "Undo",
        onClick: () => {
          opts.onUndo?.(id);
          void done.then(() => remove("proteinEntries", id));
        },
      },
    });
  }
  return { id, done };
}

export async function updateEntry(
  id: string,
  patch: Partial<Pick<ProteinEntry, "grams" | "label" | "loggedAt">>,
) {
  await update("proteinEntries", id, patch);
}

export async function deleteEntry(entry: ProteinEntry) {
  await remove("proteinEntries", entry.id);
  toast({
    title: `Deleted ${formatGrams(entry.grams)}`,
    description: entry.label ?? undefined,
    action: { label: "Undo", onClick: () => void revive("proteinEntries", entry.id) },
  });
}

// ───────────────────────────── presets ─────────────────────────────

/** Presets in the user's order (sortOrder, then creation). */
export function sortPresets(presets: readonly ProteinPreset[]): ProteinPreset[] {
  return [...presets].sort((a, b) => {
    const ao = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
    const bo = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
    return ao - bo || a.createdAt - b.createdAt;
  });
}

export async function createPreset(
  name: string,
  grams: number,
  existing: readonly ProteinPreset[],
) {
  const max = existing.reduce((m, p) => Math.max(m, p.sortOrder ?? 0), -1);
  const preset = await create("proteinPresets", {
    name: name.trim(),
    grams: Math.round(grams),
    sortOrder: Math.max(max + 1, existing.length),
  });
  toast({
    title: "Preset saved",
    description: `${preset.name} · ${formatGrams(preset.grams)}`,
    type: "success",
  });
  return preset;
}

export async function updatePreset(
  id: string,
  patch: Partial<Pick<ProteinPreset, "name" | "grams">>,
) {
  await update("proteinPresets", id, patch);
}

export async function deletePreset(preset: ProteinPreset) {
  await remove("proteinPresets", preset.id);
  toast({
    title: "Preset deleted",
    description: preset.name,
    action: { label: "Undo", onClick: () => void revive("proteinPresets", preset.id) },
  });
}

/** Move one preset up or down, renumbering the whole list so the order is explicit. */
export async function movePreset(ordered: readonly ProteinPreset[], id: string, direction: -1 | 1) {
  const list = [...ordered];
  const i = list.findIndex((p) => p.id === id);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];
  await Promise.all(
    list.map((p, index) =>
      p.sortOrder === index ? null : update("proteinPresets", p.id, { sortOrder: index }),
    ),
  );
}
