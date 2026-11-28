"use client";

import { X } from "lucide-react";
import type { Readiness } from "@/domain";
import { IconButton } from "@/components/ui/icon-button";

const OPTIONS: Array<{ value: Readiness; label: string }> = [
  { value: "great", label: "Great" },
  { value: "normal", label: "Normal" },
  { value: "low", label: "Run down" },
];

/**
 * One-tap readiness check-in before the first set, in one compact row so the first exercise
 * stays on the first screen. Run down trims the session (the result line says what changed and
 * offers Undo); Great and Normal keep it as planned. Skippable; turning it off lives in the
 * logger's settings, where the switch explains what it does.
 */
export function ReadinessCard({ onAnswer, onSkip }: { onAnswer: (r: Readiness) => void; onSkip: () => void }) {
  return (
    <section aria-label="How do you feel today?" className="mb-5 animate-rise">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-13 font-semibold text-text">How do you feel today?</h2>
        <IconButton label="Skip readiness check" icon={<X />} size="sm" onClick={onSkip} className="-mr-2" />
      </div>
      <div role="group" aria-label="Readiness" className="mt-1 grid grid-cols-3 gap-2">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onAnswer(o.value)}
            className="flex h-11 items-center justify-center rounded-control border border-border bg-surface text-15 font-medium text-text active:scale-[0.97] active:bg-surface-2 motion-reduce:active:scale-100"
          >
            {o.label}
          </button>
        ))}
      </div>
    </section>
  );
}
