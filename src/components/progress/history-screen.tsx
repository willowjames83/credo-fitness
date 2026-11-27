"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ShareButton } from "@/components/share";
import { CalendarDays, Trophy } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { Button } from "@/components/ui/button";
import { Chip, ChipGroup } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeader } from "@/components/ui/section-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useUserData } from "@/data/hooks";
import { formatMass, getExercise, personalRecords, toDisplayMass, totalStats } from "@/domain";
import { useNow, useUnits } from "@/lib/app-hooks";
import { SESSION_ICON, sessionSummary } from "./session-row";
import { fmtDate, fmtDayShort, fmtNumber } from "./format";

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
import { filterSessions, groupByWeek, sessionItems, type SessionFilter } from "./sessions";

const PAGE_WEEKS = 4;

export function HistoryScreen() {
  const [view, setView] = useState<"sessions" | "records">("sessions");
  return (
    <Screen>
      <PageHeader title="History" back="/app/progress">
        <SegmentedControl
          label="View"
          value={view}
          onValueChange={setView}
          options={[
            { value: "sessions", label: "Sessions" },
            { value: "records", label: "Records" },
          ]}
        />
      </PageHeader>
      <AllTime />
      {view === "sessions" ? <Sessions /> : <Records />}
    </Screen>
  );
}

/** All-time totals: one compact strip above the list. */
function AllTime() {
  const { data } = useUserData();
  const now = useNow();
  const units = useUnits();
  const totals = useMemo(() => totalStats(data, now), [data, now]);
  const prCount = useMemo(
    () => personalRecords(data.workouts, { asOf: now, benchmarks: data.benchmarkResults }).length,
    [data, now],
  );
  if (totals.workouts === 0 && totals.cardioTimeS === 0) return null;
  const stats: Array<{ label: string; value: string; unit?: string }> = [
    { label: "Workouts", value: fmtNumber(totals.workouts) },
    {
      label: "Volume",
      value: compact.format(Math.round(toDisplayMass(totals.volumeKg, units.mass))),
      unit: units.mass,
    },
    { label: "Cardio", value: fmtNumber(Math.round(totals.cardioTimeS / 3600)), unit: "h" },
    { label: "Records", value: fmtNumber(prCount) },
  ];
  return (
    <section aria-labelledby="all-time" className="mb-6">
      <h2 id="all-time" className="sr-only">
        All time
      </h2>
      <dl className="grid grid-cols-4 divide-x divide-border rounded-card border border-border bg-surface">
        {stats.map((x) => (
          <div key={x.label} className="flex min-w-0 flex-col items-center px-1 py-2.5 text-center">
            <dt className="text-11 text-text-2">{x.label}</dt>
            <dd className="flex items-baseline gap-0.5">
              <span className="font-mono text-17 text-text">{x.value}</span>
              {x.unit ? <span className="text-11 text-text-2">{x.unit}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Sessions() {
  const { data } = useUserData();
  const now = useNow();
  const units = useUnits();
  const [filter, setFilter] = useState<SessionFilter>("all");
  const [weeks, setWeeks] = useState(PAGE_WEEKS);
  const all = useMemo(() => sessionItems(data), [data]);
  const groups = useMemo(() => groupByWeek(filterSessions(all, filter), now), [all, filter, now]);

  if (all.length === 0) {
    return (
      <EmptyState
        icon={<CalendarDays />}
        title="No sessions yet"
        body="Finish a workout, log cardio or do a mobility routine and it lands here, grouped by week."
        action={
          <Button variant="primary" href="/app/train/session?start=next">
            Start a workout
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <ChipGroup
        label="Filter sessions"
        value={filter}
        onValueChange={(v) => setFilter((v as SessionFilter) ?? "all")}
        layout="scroll"
      >
        <Chip value="all">All</Chip>
        <Chip value="strength">Strength</Chip>
        <Chip value="cardio">Cardio</Chip>
        <Chip value="mobility">Mobility</Chip>
      </ChipGroup>
      {groups.length === 0 ? (
        <p className="text-15 text-text-2">Nothing of this kind logged yet.</p>
      ) : null}
      {groups.slice(0, weeks).map((g) => (
        <section key={g.weekStart} aria-label={g.label}>
          <SectionHeader
            title={g.label}
            action={<span className="pr-2 font-mono text-13 text-text-3">{g.items.length}</span>}
          />
          <ListGroup>
            {g.items.map((s) => (
              <ListRow
                key={s.id}
                href={`/app/progress/history/${s.id}`}
                leading={SESSION_ICON[s.kind]}
                title={s.title}
                description={sessionSummary(s, units.mass, units.distance)}
                trailing={<span className="text-13">{fmtDayShort(s.at).replace(/ \w+$/, "")}</span>}
              />
            ))}
          </ListGroup>
        </section>
      ))}
      {groups.length > weeks ? (
        <Button variant="secondary" onClick={() => setWeeks((w) => w + PAGE_WEEKS)}>
          Show earlier weeks
        </Button>
      ) : null}
    </div>
  );
}

function Records() {
  const { data } = useUserData();
  const now = useNow();
  const units = useUnits();
  const prs = useMemo(
    () =>
      personalRecords(data.workouts, { asOf: now, benchmarks: data.benchmarkResults }).reverse(),
    [data.workouts, data.benchmarkResults, now],
  );
  if (prs.length === 0) {
    return (
      <EmptyState
        icon={<Trophy />}
        title="No records yet"
        body="Your first session with a lift sets a baseline. Beat it and the new best estimated 1RM shows up here."
      />
    );
  }
  return (
    <ol className="relative flex flex-col">
      {prs.slice(0, 100).map((pr, i) => {
        const name = getExercise(pr.exerciseId, data.customExercises)?.name ?? pr.exerciseId;
        const gain = pr.previousE1rmKg != null ? pr.e1rmKg - pr.previousE1rmKg : null;
        return (
          <li key={`${pr.workoutId}-${pr.exerciseId}-${i}`} className="relative pl-7">
            <span aria-hidden className="absolute top-0 bottom-0 left-[5px] w-px bg-border" />
            <span
              aria-hidden
              className="absolute top-5 left-0 size-[11px] rounded-full border-2 border-bg bg-ember"
            />
            <div className="flex items-center gap-1">
              <Link
                href={`/app/train/exercises/${pr.exerciseId}`}
                className="block min-w-0 flex-1 rounded-control py-3 pr-2 hover:bg-surface-2/60"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-15 font-medium text-text">{name}</span>
                  <span className="shrink-0 font-mono text-15 text-text">
                    {formatMass(pr.e1rmKg, units.mass)}
                  </span>
                </span>
                <span className="flex items-baseline justify-between gap-3 text-13 text-text-2">
                  <span>
                    {fmtDate(pr.achievedAt, now)} · {formatMass(pr.set.massKg, units.mass)} ×{" "}
                    {pr.set.reps}
                  </span>
                  {gain != null ? (
                    <span className="shrink-0 font-mono text-success-ink">
                      +{formatMass(gain, units.mass)}
                    </span>
                  ) : null}
                </span>
              </Link>
              <ShareButton target={{ kind: "pr", record: pr }} label={`Share ${name} record`} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
