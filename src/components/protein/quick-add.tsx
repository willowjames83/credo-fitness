"use client";

import { Bookmark, Pencil } from "lucide-react";
import { QUICK_PROTEIN_ADDS, type ProteinPreset } from "@/domain";
import { chipStyles } from "@/components/ui";
import { cn } from "@/lib/cn";
import { Grams } from "./grams";
import type { AddRequest } from "./protein-screen";

/** One-tap adds: the fixed 10–50 g amounts, then the user's presets. */
export function QuickAdd({
  presets,
  onAdd,
  onManagePresets,
}: {
  presets: readonly ProteinPreset[];
  onAdd: (req: AddRequest) => void;
  onManagePresets: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Quick add" className="grid grid-cols-5 gap-2">
        {QUICK_PROTEIN_ADDS.map((g) => (
          <button
            key={g}
            type="button"
            aria-label={`Add ${g} grams`}
            onClick={() => onAdd({ grams: g })}
            className={cn(
              "flex h-15 flex-col items-center justify-center rounded-control border border-border bg-surface text-text",
              "transition-[background-color,border-color,transform] duration-100 ease-out select-none",
              "hover:border-border-strong/60 active:scale-[0.94] active:border-nutrition active:bg-nutrition-tint",
            )}
          >
            <span className="font-mono text-22 leading-none font-medium tracking-[-0.02em]">
              +{g}
            </span>
            <span className="mt-1 text-11 leading-none text-text-3">g</span>
          </button>
        ))}
      </div>

      <div
        className="-mx-gutter flex items-center gap-2 overflow-x-auto px-gutter py-1 [scrollbar-width:none]"
        role="group"
        aria-label="Presets"
      >
        {presets.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onAdd({ grams: p.grams, label: p.name, sourceId: p.id })}
            className={chipStyles(
              "neutral",
              "h-11 gap-2 px-4 text-15 text-text active:bg-surface-2",
            )}
          >
            <span className="max-w-[16ch] truncate">{p.name}</span>
            <Grams value={p.grams} className="text-13 text-text-2" />
          </button>
        ))}
        <button
          type="button"
          onClick={onManagePresets}
          className={chipStyles("neutral", "h-11 border-dashed px-4 text-15")}
        >
          {presets.length === 0 ? (
            <>
              <Bookmark aria-hidden />
              Save a preset
            </>
          ) : (
            <>
              <Pencil aria-hidden />
              Edit presets
            </>
          )}
        </button>
      </div>
    </div>
  );
}
