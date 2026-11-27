"use client";

import { X } from "lucide-react";
import { rirPhrase } from "@/domain";
import { IconButton } from "@/components/ui/icon-button";

/**
 * After an exercise's working sets: how did it feel against the effort target? Stored as the
 * exercise RIR (0, 2 or 3 = "3 or more"), which sets next time's load. Skippable.
 */
export function RirPrompt({
  name,
  target,
  onAnswer,
  onSkip,
}: {
  name: string;
  /** The exercise's prescribed reps in reserve (most sets), when known. */
  target?: number | null;
  onAnswer: (rir: number) => void;
  onSkip: () => void;
}) {
  const options = [
    { rir: 0, label: "Maxed out", line: "0 left" },
    { rir: 2, label: "On target", line: "1–2 left" },
    { rir: 3, label: "Too easy", line: "3+ left" },
  ] as const;
  return (
    <section aria-label={`How did ${name} feel?`} className="mb-5 animate-rise">
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 truncate text-13 font-semibold text-text">
          How did {name} feel? <span className="font-normal text-text-2">Target: {rirPhrase(target ?? 2)}</span>
        </h2>
        <IconButton label="Skip effort rating" icon={<X />} size="sm" onClick={onSkip} className="-mr-2 shrink-0" />
      </div>
      <div className="mt-1 grid grid-cols-3 gap-2">
        {options.map((o) => (
          <button
            key={o.rir}
            type="button"
            onClick={() => onAnswer(o.rir)}
            aria-label={`${o.label} (${o.line})`}
            className="flex h-11 items-center justify-center rounded-control border border-border bg-surface text-13 font-semibold text-text active:scale-[0.97] active:bg-surface-2"
          >
            {o.label}
          </button>
        ))}
      </div>
    </section>
  );
}
