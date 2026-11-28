"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Bookmark, BookmarkCheck, Search } from "lucide-react";
import { IconButton, SegmentedControl, Sheet, TextField } from "@/components/ui";
import { searchProteinSources, type ProteinPreset, type ProteinSource } from "@/domain";
import { createPreset } from "./actions";
import { servingsLabel } from "./format";
import { Grams } from "./grams";
import type { AddRequest } from "./protein-screen";

const SERVINGS = ["0.5", "1", "1.5", "2"] as const;
type Servings = (typeof SERVINGS)[number];

function gramsFor(source: ProteinSource, servings: number): number {
  return Math.round(source.proteinG * servings);
}

function entryLabel(source: ProteinSource, servings: number): string {
  const name = source.brand ? `${source.brand} ${source.name}` : source.name;
  return servings === 1 ? name : `${name} × ${servingsLabel(servings)}`;
}

/** Search common foods; tapping one adds its protein (× servings). */
export function LookupSheet({
  open,
  onOpenChange,
  onAdd,
  presets,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (req: AddRequest) => void;
  presets: readonly ProteinPreset[];
}) {
  const [query, setQuery] = useState("");
  const [servings, setServings] = useState<Servings>("1");
  const deferred = useDeferredValue(query);
  const results = useMemo(() => searchProteinSources(deferred, 30), [deferred]);
  const n = Number(servings);

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          setQuery("");
          setServings("1");
        }
      }}
      title="Look up food"
      description="Typical servings. Tap one to add its protein."
      className="md:min-h-[70dvh]"
    >
      <div className="sticky top-0 z-10 -mx-gutter flex flex-col gap-3 bg-surface px-gutter pb-3 md:-mx-6 md:px-6">
        <TextField
          label="Search foods"
          hideLabel
          type="search"
          placeholder="Chicken, yogurt, whey…"
          leading={<Search />}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
          enterKeyHint="search"
        />
        <div className="flex items-center gap-3">
          <span className="label-caps shrink-0 text-text-2" id="servings-label">
            Servings
          </span>
          <SegmentedControl
            label="Servings"
            size="sm"
            className="flex-1"
            value={servings}
            onValueChange={setServings}
            options={SERVINGS.map((s) => ({ value: s, label: servingsLabel(Number(s)) }))}
          />
        </div>
      </div>

      {results.length === 0 ? (
        <p className="py-8 text-center text-15 text-text-2">
          Nothing matches “{deferred.trim()}”. Try a simpler word, or add a custom amount.
        </p>
      ) : (
        <ul className="-mx-gutter md:-mx-6" aria-label="Results">
          {!deferred.trim() ? (
            <li className="label-caps px-gutter pt-1 pb-2 text-text-3 md:px-6">
              High-protein staples
            </li>
          ) : null}
          {results.map((s) => {
            const grams = gramsFor(s, n);
            const label = entryLabel(s, n);
            const saved = presets.some((p) => p.name === label && p.grams === grams);
            return (
              <li key={s.id} className="flex items-center border-t border-border first:border-t-0">
                <button
                  type="button"
                  aria-label={`Add ${label}, ${grams} grams (${n === 1 ? s.serving : `${servingsLabel(n)} × ${s.serving}`})`}
                  onClick={() => {
                    onAdd({ grams, label, sourceId: s.id });
                    onOpenChange(false);
                    setQuery("");
                    setServings("1");
                  }}
                  className="flex min-h-15 min-w-0 flex-1 items-center gap-3 py-2.5 pl-gutter text-left transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2 md:pl-6"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-15 font-medium text-text">
                      {s.brand ? <span className="text-text-2">{s.brand} · </span> : null}
                      {s.name}
                    </span>
                    <span className="truncate text-13 text-text-2">
                      {n === 1 ? s.serving : `${servingsLabel(n)} × ${s.serving}`}
                    </span>
                  </span>
                  <Grams value={grams} className="shrink-0 pr-1 text-17 font-medium text-text" />
                </button>
                <IconButton
                  label={saved ? `${s.name} is a preset` : `Save ${s.name} as a preset`}
                  icon={saved ? <BookmarkCheck /> : <Bookmark />}
                  className="mr-2 text-text-2 md:mr-4"
                  disabled={saved}
                  onClick={() => void createPreset(label, grams, presets)}
                />
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
