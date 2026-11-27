"use client";

import { useEffect, useState } from "react";
import { Check, Heart } from "lucide-react";
import { Stepper } from "@/components/ui/stepper";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

const REST_SECONDS = 120;

function clock(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * A working copy of the logger's set card, with local state only: steppers for load and reps, tap
 * to complete the set, and the rest timer that starts on its own. Nothing is saved.
 */
export function SetLoggerDemo() {
  const [weight, setWeight] = useState<number>(82.5);
  const [reps, setReps] = useState<number>(8);
  const [doneAt, setDoneAt] = useState<number | null>(null);
  const [now, setNow] = useState<number>(0);

  useEffect(() => {
    if (doneAt === null) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [doneAt]);

  const done = doneAt !== null;
  const left = done
    ? Math.max(0, REST_SECONDS - Math.floor((Math.max(now, doneAt) - doneAt) / 1000))
    : REST_SECONDS;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-17 font-semibold text-text">Romanian deadlift</p>
          <p className="mt-0.5 text-13 text-text-2">
            Set 3 of 4 · last time <span className="font-mono">80 × 8</span>
          </p>
        </div>
        <Badge tone="ember" className="mt-0.5">
          <Heart aria-hidden className="fill-current" /> Favourite
        </Badge>
      </div>

      <p className="mt-4 rounded-control bg-surface-2 px-3 py-2 text-13 text-text-2">
        Recommended <span className="font-mono text-text">82.5 kg × 8</span>: you finished last
        session with two reps in reserve, so the load goes up 2.5%, rounded to your plates.
      </p>

      <div className="mt-5 grid grid-cols-1 gap-4">
        <Stepper
          label="Weight"
          value={weight}
          onValueChange={setWeight}
          step={2.5}
          min={0}
          max={400}
          unit="kg"
          disabled={done}
        />
        <Stepper
          label="Reps"
          value={reps}
          onValueChange={setReps}
          step={1}
          min={0}
          max={50}
          integer
          disabled={done}
        />
      </div>

      <div className="mt-auto pt-5">
        <button
          type="button"
          aria-pressed={done}
          onClick={() => {
            if (done) setDoneAt(null);
            else {
              const t = Date.now();
              setDoneAt(t);
              setNow(t);
            }
          }}
          className={cn(
            "flex h-13 w-full items-center justify-center gap-2 rounded-control text-17 font-semibold transition-[background-color,color,transform] duration-150 active:scale-[0.98]",
            done
              ? "border border-border bg-surface-2 text-text"
              : "bg-text text-bg hover:bg-text/88",
          )}
        >
          {done ? (
            <>
              <Check aria-hidden className="size-5 text-success-ink" />
              Logged · rest <span className="font-mono tabular-nums">{clock(left)}</span>
            </>
          ) : (
            "Complete set"
          )}
        </button>
        <p aria-live="polite" className="sr-only">
          {done ? `Set logged: ${weight} kilograms for ${reps} reps. Rest timer started.` : ""}
        </p>
      </div>
    </div>
  );
}
