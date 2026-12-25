"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ProgressBar } from "@/components/ui/progress-bar";
import { toast } from "@/components/ui/toast";
import { create, now, remove } from "@/data/repo";
import type { ScoreCategory } from "@/domain";

const QUICK_ADDS = [10, 20, 30, 40, 50] as const;

/**
 * Zone 2 this week and protein today (with one-tap adds), each only while its category counts for
 * this person; nothing when neither does. The week's sessions are the strip's ("Your week").
 */
export function WeekCard({
  enabled,
  zone2,
  zone2Target,
  proteinToday,
  proteinTarget,
  todayKey,
}: {
  enabled: readonly ScoreCategory[];
  zone2: number;
  zone2Target: number;
  proteinToday: number;
  proteinTarget: number;
  todayKey: string;
}) {
  const [busy, setBusy] = useState(false);
  const cardio = enabled.includes("cardio");
  const nutrition = enabled.includes("nutrition");
  if (!cardio && !nutrition) return null;

  async function addProtein(grams: number) {
    setBusy(true);
    try {
      const entry = await create("proteinEntries", {
        day: todayKey,
        loggedAt: now(),
        grams,
        label: null,
        sourceId: null,
      });
      toast({
        title: `Added ${grams} g protein`,
        action: {
          label: "Undo",
          onClick: () => {
            void remove("proteinEntries", entry.id);
          },
        },
      });
    } catch {
      toast({ title: "Could not add protein", type: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="week-heading"
      className="rounded-card border border-border bg-surface p-5"
    >
      <h2 id="week-heading" className="label-caps text-text-2">
        {cardio ? "This week" : "Today"}
      </h2>

      <div className="mt-4 flex flex-col gap-4">
        {cardio ? (
          <Link href="/app/train/cardio" className="-m-1 rounded-control p-1">
            <ProgressBar
              label="Zone 2 minutes"
              value={zone2}
              max={zone2Target}
              tone="cardio"
              valueLabel={
                <span className="font-mono">
                  {zone2} / {zone2Target} min
                </span>
              }
            />
          </Link>
        ) : null}

        {nutrition ? (
          <div>
            <Link href="/app/protein" className="-m-1 block rounded-control p-1">
              <ProgressBar
                label="Protein today"
                value={proteinToday}
                max={proteinTarget || 1}
                tone="nutrition"
                valueLabel={
                  <span className="font-mono" data-testid="protein-today">
                    {Math.round(proteinToday)} / {proteinTarget} g
                  </span>
                }
              />
            </Link>
            <div className="mt-2.5 flex items-center gap-2">
              <span className="sr-only">Quick add protein</span>
              {QUICK_ADDS.map((g) => (
                <button
                  key={g}
                  type="button"
                  disabled={busy}
                  onClick={() => addProtein(g)}
                  aria-label={`Add ${g} grams of protein`}
                  className="flex h-11 flex-1 items-center justify-center gap-0.5 rounded-control border border-border bg-bg font-mono text-13 text-text transition-[background-color,transform] duration-100 hover:border-border-strong active:scale-95 active:bg-surface-2 disabled:opacity-60"
                >
                  <Plus aria-hidden className="size-3 text-text-3" />
                  {g}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
