"use client";

import { useState } from "react";
import { HeartPulse } from "lucide-react";
import { Button, EmptyState, SectionHeader } from "@/components/ui";
import { ZoneBar } from "@/components/charts";
import { CARDIO_PROTOCOLS } from "@/domain/cardio/protocols";
import { zoneSecondsFor } from "@/domain/cardio/zones";
import type { CardioSession } from "@/domain/types";
import { useUnits } from "@/lib/app-hooks";
import { sessionDetail, shortDate } from "./format";
import { ACTIVITY_BY_ID } from "./meta";
import { CardioSessionSheet } from "./session-sheet";

const PAGE = 6;

/** Latest sessions, newest first; tap one to edit or delete it. */
export function RecentCardio({
  sessions,
  maxHr,
  now,
  onLog,
}: {
  sessions: CardioSession[];
  maxHr: number;
  now: number;
  onLog: () => void;
}) {
  const units = useUnits();
  const [editing, setEditing] = useState<CardioSession | null>(null);
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const sorted = [...sessions].sort((a, b) => b.startedAt - a.startedAt);

  return (
    <section aria-labelledby="recent-cardio">
      <SectionHeader
        title={<span id="recent-cardio">Recent sessions</span>}
        action={
          sorted.length > 0 ? (
            <Button variant="ghost" size="sm" href="/app/progress/history">
              History
            </Button>
          ) : null
        }
      />
      {sorted.length === 0 ? (
        <EmptyState
          icon={<HeartPulse />}
          title="No cardio yet"
          body="Log a walk, ride or run, or start a guided session, and your Zone 2 minutes start counting."
          action={<Button onClick={onLog}>Log cardio</Button>}
        />
      ) : (
        <>
          <ul
            className="overflow-hidden rounded-card border border-border bg-surface"
            data-testid="recent-cardio"
          >
            {sorted.slice(0, limit).map((s) => {
              const a = ACTIVITY_BY_ID[s.type] ?? ACTIVITY_BY_ID.other;
              const Icon = a.icon;
              const zones = zoneSecondsFor(s, { maxHr });
              return (
                <li key={s.id} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(s);
                      setOpen(true);
                    }}
                    className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2/60 active:bg-surface-2"
                    aria-label={`${CARDIO_PROTOCOLS[s.protocol].name}, ${a.label}, ${shortDate(s.startedAt, now)}. Edit`}
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-cardio-tint text-cardio-ink">
                      <Icon aria-hidden className="size-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-15 font-medium">
                          {CARDIO_PROTOCOLS[s.protocol].name} · {a.label}
                        </span>
                        <span className="shrink-0 text-13 text-text-2">
                          {shortDate(s.startedAt, now)}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-13 text-text-2">
                        {sessionDetail(s, units.distance)}
                      </span>
                      <span className="mt-2 flex items-center gap-2">
                        <ZoneBar
                          seconds={zones.seconds}
                          showLegend={false}
                          className="max-w-[160px]"
                          label="Time in zones"
                        />
                        {zones.source !== "recorded" ? (
                          <span className="text-11 text-text-3">zones estimated</span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {sorted.length > limit ? (
            <Button
              variant="ghost"
              block
              className="mt-2"
              onClick={() => setLimit((l) => l + PAGE * 2)}
            >
              Show more
            </Button>
          ) : null}
        </>
      )}
      <CardioSessionSheet
        open={open}
        onOpenChange={setOpen}
        mode="edit"
        session={editing ?? undefined}
      />
    </section>
  );
}
