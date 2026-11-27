"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ProgressBar } from "@/components/ui/progress-bar";
import { toast } from "@/components/ui/toast";
import { create, now, remove } from "@/data/repo";
import type { WeekSessions } from "@/domain";
import { cn } from "@/lib/cn";

const QUICK_ADDS = [10, 20, 30, 40, 50] as const;

/** This week at a glance: sessions, Zone 2, protein today (with one-tap adds) and streaks. */
export function WeekCard({
  sessions,
  planned,
  zone2,
  zone2Target,
  proteinToday,
  proteinTarget,
  todayKey,
  trainingStreak,
  proteinStreak,
}: {
  sessions: WeekSessions;
  planned: number;
  zone2: number;
  zone2Target: number;
  proteinToday: number;
  proteinTarget: number;
  todayKey: string;
  trainingStreak: number;
  proteinStreak: number;
}) {
  const [busy, setBusy] = useState(false);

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

  const left = Math.max(0, proteinTarget - proteinToday);

  return (
    <section
      aria-labelledby="week-heading"
      className="rounded-card border border-border bg-surface p-5"
    >
      <h2 id="week-heading" className="label-caps text-text-2">
        This week
      </h2>

      <div className="mt-4 flex flex-col gap-5">
        <Link href="/app/train" className="group -m-1 flex flex-col gap-2 rounded-control p-1">
          <span className="flex items-baseline justify-between gap-3 text-15">
            <span className="font-medium text-text">Strength sessions</span>
            <span className="font-mono text-13 text-text-2">
              {sessions.strength} / {planned}
            </span>
          </span>
          <span aria-hidden className="flex gap-1.5">
            {Array.from({ length: Math.max(planned, sessions.strength) }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "h-1.5 flex-1 rounded-full",
                  i < sessions.strength ? "bg-strength" : "bg-surface-2",
                )}
              />
            ))}
          </span>
          {sessions.cardio + sessions.mobility > 0 ? (
            <span className="text-13 text-text-3">
              Plus {sessions.cardio} cardio and {sessions.mobility} mobility
            </span>
          ) : null}
        </Link>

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
          <div className="mt-3 flex items-center gap-2">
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
          <p className="mt-2 text-13 text-text-3">
            {left > 0 ? `${Math.round(left)} g to go today` : "Target met today"}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 border-t border-border pt-4">
          <Streak
            value={trainingStreak}
            unit={trainingStreak === 1 ? "week" : "weeks"}
            label="Training streak"
          />
          <Streak
            value={proteinStreak}
            unit={proteinStreak === 1 ? "day" : "days"}
            label="Protein streak"
          />
        </div>
      </div>
    </section>
  );
}

function Streak({ value, unit, label }: { value: number; unit: string; label: string }) {
  return (
    <div>
      <span className="block text-13 text-text-2">{label}</span>
      <span className="mt-0.5 flex items-baseline gap-1">
        <span className={cn("font-mono text-22", value > 0 ? "text-text" : "text-text-3")}>
          {value}
        </span>
        <span className="text-13 text-text-2">{unit}</span>
      </span>
    </div>
  );
}
