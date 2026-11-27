"use client";

import { BatteryLow, Smile, Sun, X } from "lucide-react";
import type { Readiness } from "@/domain";
import { IconButton } from "@/components/ui/icon-button";

const OPTIONS: Array<{ value: Readiness; label: string; line: string; icon: typeof Sun }> = [
  { value: "great", label: "Great", line: "As planned", icon: Sun },
  { value: "normal", label: "Normal", line: "As planned", icon: Smile },
  { value: "low", label: "Run down", line: "Ease off", icon: BatteryLow },
];

/** One-tap readiness check-in before the first set. Skippable; "Don't ask again" turns it off. */
export function ReadinessCard({ onAnswer, onSkip, onNever }: { onAnswer: (r: Readiness) => void; onSkip: () => void; onNever: () => void }) {
  return (
    <section aria-label="How do you feel today?" className="mb-6 animate-rise rounded-card border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-15 font-semibold text-text">How do you feel today?</h2>
          <p className="text-13 text-text-2">Run down trims a few sets, accessories first, and adds a rep in reserve. Feeling great never adds load.</p>
        </div>
        <IconButton label="Skip readiness check" icon={<X />} size="sm" onClick={onSkip} className="-mt-1 -mr-1" />
      </div>
      <div role="group" aria-label="Readiness" className="mt-3 grid grid-cols-3 gap-2">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onAnswer(o.value)}
            className="flex h-18 flex-col items-center justify-center gap-0.5 rounded-control border border-border bg-surface-2 active:scale-[0.97] active:bg-border"
          >
            <o.icon aria-hidden className="size-[18px] text-text-2" />
            <span className="text-15 font-medium text-text">{o.label}</span>
            <span className="text-11 text-text-3">{o.line}</span>
          </button>
        ))}
      </div>
      <button type="button" onClick={onNever} className="mt-2 min-h-11 w-full text-center text-13 text-text-2 hover:text-text">
        Don’t ask again
      </button>
    </section>
  );
}
