"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Ring } from "@/components/charts/ring";
import { cn } from "@/lib/cn";
import { useMounted } from "./use-mounted";

const TARGET = 150;
const QUICK = [10, 20, 30, 50];

/** A working copy of the protein screen's ring and quick adds, with local state only. */
export function ProteinDemo() {
  const [grams, setGrams] = useState(96);
  const mounted = useMounted();
  const left = Math.max(0, TARGET - grams);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-baseline justify-between">
        <p className="text-17 font-semibold text-text">Protein today</p>
        <p className="text-13 text-text-2">
          Target <span className="font-mono text-text">{TARGET} g</span>
        </p>
      </div>

      <div className="flex flex-1 items-center justify-center py-6">
        {mounted ? (
          <Ring
            value={grams}
            max={TARGET}
            size={168}
            tone="nutrition"
            label={`Protein ${grams} of ${TARGET} g`}
          >
            <span className="flex flex-col items-center">
              <span className="font-display display-tight text-44 leading-none text-text">
                {grams}
              </span>
              <span className="mt-1 text-13 text-text-2">
                {left > 0 ? `${left} g to go` : "Target hit"}
              </span>
            </span>
          </Ring>
        ) : (
          <div aria-hidden className="size-[168px]" />
        )}
      </div>

      <div className="grid grid-cols-5 gap-2">
        {QUICK.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGrams((v) => Math.min(400, v + g))}
            className={cn(
              "flex h-13 items-center justify-center rounded-control border border-border bg-surface font-mono text-15 text-text",
              "transition-[background-color,transform] duration-100 hover:bg-surface-2 active:scale-[0.95]",
            )}
            aria-label={`Add ${g} grams`}
          >
            +{g}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setGrams(0)}
          aria-label="Reset the example to zero"
          className="flex h-13 items-center justify-center rounded-control text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
        >
          <RotateCcw aria-hidden className="size-4.5" />
        </button>
      </div>
    </div>
  );
}
