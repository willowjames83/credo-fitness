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
    <section aria-label={`How did ${name} feel?`} className="mb-6 animate-rise rounded-card border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-15 font-semibold text-text">How did {name} feel?</h2>
          <p className="text-13 text-text-2">
            The target was {rirPhrase(target ?? 2)} on the last set. Your answer sets next time’s load.
          </p>
        </div>
        <IconButton label="Skip effort rating" icon={<X />} size="sm" onClick={onSkip} className="-mt-1 -mr-1" />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {options.map((o) => (
          <button
            key={o.rir}
            type="button"
            onClick={() => onAnswer(o.rir)}
            aria-label={`${o.label} (${o.line})`}
            className="flex h-18 flex-col items-center justify-center rounded-control border border-border bg-surface-2 active:scale-[0.97] active:bg-border"
          >
            <span className="text-15 font-semibold text-text">{o.label}</span>
            <span className="font-mono text-13 text-text-2">{o.line}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
