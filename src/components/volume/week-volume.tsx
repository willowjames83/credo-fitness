"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ALL_MUSCLE_GROUPS, loggedVolume, plannedVsLogged, type UserData } from "@/domain";
import { cn } from "@/lib/cn";
import { setsNumber } from "@/lib/programming";
import { VolumeBars, VolumeLegend } from "./volume-bars";

/**
 * This week on the Train hub: hard sets per muscle logged so far against the plan, with what
 * the remaining sessions will add, and the week's totals.
 */
export function ThisWeekVolume({ data, now }: { data: UserData; now: number }) {
  const [all, setAll] = useState(false);
  const { pvl, week } = useMemo(() => ({ pvl: plannedVsLogged(data, now), week: loggedVolume(data, { asOf: now, weeks: 1 }).weeks[0]! }), [data, now]);
  if (!pvl.programId) return null;
  const band = new Map(week.muscles.map((m) => [m.muscle, m]));
  const rows = ALL_MUSCLE_GROUPS.map((m) => ({
    muscle: m,
    sets: pvl.logged[m],
    remaining: pvl.remaining[m],
    planned: pvl.planned[m],
    min: band.get(m)?.min ?? 0,
    max: band.get(m)?.max ?? 0,
    excluded: band.get(m)?.status === "excluded",
  }));
  const remainingSessions = pvl.remainingDayIds.length;
  return (
    <section aria-labelledby="week-volume-title" data-testid="week-volume">
      <div className="flex min-h-9 items-center justify-between gap-3 pb-3">
        <h2 id="week-volume-title" className="label-caps text-text-2">
          Volume this week
        </h2>
        <Link href="/app/progress/volume" className="-mr-2 flex min-h-11 items-center gap-0.5 px-2 text-13 font-medium text-text-2 hover:text-text">
          Trends <ChevronRight aria-hidden className="size-4" />
        </Link>
      </div>
      <div className="rounded-card border border-border bg-surface p-4">
        <dl className="mb-4 grid grid-cols-3 gap-3">
          <Total label="Working sets" value={week.workingSets} />
          <Total label="Hard sets" value={pvl.totals.logged} of={pvl.totals.planned} testId="week-hard-sets" />
          <Total label="Still to come" value={pvl.totals.remaining} hint={`${remainingSessions} ${remainingSessions === 1 ? "session" : "sessions"}`} />
        </dl>
        <div className={cn(!all && "max-h-[248px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_80%,transparent)]")}>
          <VolumeBars label="Hard sets per muscle this week, logged against planned" variant="compact" rows={rows} statusFrom="projected" />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
          <VolumeLegend remaining />
          <button type="button" onClick={() => setAll((a) => !a)} className="min-h-11 shrink-0 px-1 text-13 font-medium text-text-2 hover:text-text" aria-expanded={all}>
            {all ? "Less" : "All muscles"}
          </button>
        </div>
      </div>
    </section>
  );
}

function Total({ label, value, of, hint, testId }: { label: string; value: number; of?: number; hint?: string; testId?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="label-caps text-text-3">{label}</dt>
      <dd className="font-mono text-22 text-text" data-testid={testId}>
        {setsNumber(value)}
        {of != null ? <span className="text-15 text-text-3"> / {setsNumber(of)}</span> : null}
      </dd>
      {hint ? <dd className="text-11 text-text-3">{hint}</dd> : null}
    </div>
  );
}
