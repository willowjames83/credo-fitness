"use client";

import { X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";

const OPTIONS = [
  { rir: 0, value: "0", label: "Maxed out" },
  { rir: 2, value: "1–2", label: "Good effort" },
  { rir: 3, value: "3+", label: "Felt easy" },
] as const;

/** After an exercise's working sets: how many reps were left in the tank? Skippable. */
export function RirPrompt({ name, onAnswer, onSkip }: { name: string; onAnswer: (rir: number) => void; onSkip: () => void }) {
  return (
    <section aria-label={`How did ${name} feel?`} className="mb-6 animate-rise rounded-card border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-15 font-semibold text-text">How did {name} feel?</h2>
          <p className="text-13 text-text-2">Reps left in the tank on the last set. It sets next time’s load.</p>
        </div>
        <IconButton label="Skip effort rating" icon={<X />} size="sm" onClick={onSkip} className="-mt-1 -mr-1" />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {OPTIONS.map((o) => (
          <button
            key={o.rir}
            type="button"
            onClick={() => onAnswer(o.rir)}
            className="flex h-16 flex-col items-center justify-center rounded-control border border-border bg-surface-2 active:scale-[0.97] active:bg-border"
          >
            <span className="font-mono text-17 font-medium text-text">{o.value}</span>
            <span className="text-13 text-text-2">{o.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
