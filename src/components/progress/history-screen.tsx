"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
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
import {
  formatMass,
  getExercise,
  liftsByImportance,
  personalRecords,
  toDisplayMass,
  totalStats,
  type Id,
  type Workout,
} from "@/domain";
import { Sheet } from "@/components/ui/sheet";
import { setsText } from "@/components/exercises/exercise-history";
import { useNow, useUnits } from "@/lib/app-hooks";
import { sessionSummary } from "./session-row";
import { fmtDate, fmtDayShort, fmtNumber } from "./format";
import { recordText } from "@/components/workout/format";

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
import { filterSessions, groupByWeek, sessionItems, type SessionFilter } from "./sessions";

const PAGE_WEEKS = 2;
const PAGE_RECORDS = 20;

/** `?exercise=<id>` narrows sessions and records to one lift. */
function useLiftFilter(): [Id | null, (id: Id | null) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const id = params.get("exercise");
  return [
    id,
    (next) =>
      router.replace(next ? `${pathname}?exercise=${encodeURIComponent(next)}` : pathname, {
        scroll: false,
      }),
  ];
}

function workoutHas(w: Workout, exerciseId: Id): boolean {
  return w.exercises.some(
    (e) => e.exerciseId === exerciseId && e.sets.some((s) => s.kind === "working" && s.completedAt),
  );
}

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
      <LiftFilter />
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
    () =>
      personalRecords(data.workouts, {
        asOf: now,
        benchmarks: data.benchmarkResults,
        custom: data.customExercises,
      }).length,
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
  const [lift] = useLiftFilter();
  const [weeks, setWeeks] = useState(PAGE_WEEKS);
  const all = useMemo(() => sessionItems(data), [data]);
  const groups = useMemo(() => {
    const items = lift
      ? all.filter((s) => s.kind === "strength" && workoutHas(s.record, lift))
      : filterSessions(all, filter);
    return groupByWeek(items, now);
  }, [all, filter, lift, now]);
  const liftDef = lift ? getExercise(lift, data.customExercises) : undefined;
  // One lift is about one session a week: show more weeks per page so a page is still a list.
  const shownWeeks = lift ? weeks * 4 : weeks;
  /** With a lift chosen, each row shows that lift's sets. */
  const describe = (s: (typeof all)[number]) => {
    if (!lift || !liftDef || s.kind !== "strength")
      return sessionSummary(s, units.mass, units.distance);
    const sets = s.record.exercises
      .filter((e) => e.exerciseId === lift)
      .flatMap((e) => e.sets.filter((x) => x.kind === "working" && x.completedAt))
      .map((x) => ({
        massKg: x.massKg,
        reps: x.reps ?? 0,
        durationS: x.durationS ?? 0,
        distanceM: x.distanceM ?? 0,
      }));
    return setsText(sets, liftDef, units.mass);
  };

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
      {lift ? null : (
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
      )}
      {groups.length === 0 ? (
        <p className="text-15 text-text-2">Nothing of this kind logged yet.</p>
      ) : null}
      {groups.slice(0, shownWeeks).map((g) => (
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
                title={s.title}
                description={describe(s)}
                trailing={<span className="text-13">{fmtDayShort(s.at).replace(/ \w+$/, "")}</span>}
              />
            ))}
          </ListGroup>
        </section>
      ))}
      {groups.length > shownWeeks ? (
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
  const [lift] = useLiftFilter();
  const prs = useMemo(
    () =>
      personalRecords(data.workouts, {
        asOf: now,
        benchmarks: data.benchmarkResults,
        custom: data.customExercises,
      })
        .filter((p) => !lift || p.exerciseId === lift)
        .reverse(),
    [data.workouts, data.benchmarkResults, data.customExercises, lift, now],
  );
  const [shown, setShown] = useState(PAGE_RECORDS);
  if (prs.length === 0) {
    return (
      <EmptyState
        icon={<Trophy />}
        title="No records yet"
        body="Your first session with a lift sets a baseline. Beat it and the record shows up here."
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <ol
        className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border"
        aria-label="Records, newest first"
      >
        {prs.slice(0, shown).map((pr, i) => {
          const name = getExercise(pr.exerciseId, data.customExercises)?.name ?? pr.exerciseId;
          const rec = recordText(pr, units.mass);
          return (
            <li key={`${pr.workoutId}-${pr.exerciseId}-${i}`} className="flex items-center">
              <Link
                href={`/app/train/exercises/${pr.exerciseId}`}
                className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-15 font-medium text-text">{name}</span>
                  <span className="block truncate text-13 text-text-2">
                    {fmtDate(pr.achievedAt, now)} · {formatMass(pr.set.massKg, units.mass)} ×{" "}
                    {pr.set.reps}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  {/* An e1RM record leads with the estimate; a set record (the set is on the left) with its gain. */}
                  {rec.value ? (
                    <span className="block font-mono text-15 text-text">{rec.value}</span>
                  ) : rec.gain ? (
                    <span className="block font-mono text-15 text-success-ink">{rec.gain}</span>
                  ) : null}
                  <span className="block text-13 text-text-2">
                    {rec.value && rec.gain ? (
                      <span className="font-mono text-success-ink">{rec.gain} </span>
                    ) : null}
                    {rec.label}
                  </span>
                </span>
              </Link>
              <ShareButton target={{ kind: "pr", record: pr }} label={`Share ${name} record`} />
            </li>
          );
        })}
      </ol>
      {prs.length > shown ? (
        <Button variant="secondary" onClick={() => setShown((n) => n + PAGE_RECORDS)}>
          Show earlier records
        </Button>
      ) : null}
    </div>
  );
}

/** The lift the lists are narrowed to, with a clear button; or a quiet "By lift" that picks one. */
function LiftFilter() {
  const { data } = useUserData();
  const now = useNow();
  const [lift, setLift] = useLiftFilter();
  const [open, setOpen] = useState(false);
  const lifts = useMemo(() => (open ? liftsByImportance(data, now) : []), [open, data, now]);
  const name = lift ? (getExercise(lift, data.customExercises)?.name ?? lift) : null;
  if (!data.workouts.some((w) => w.status === "completed")) return null;
  return (
    <div className="-mt-3 mb-4 flex min-h-11 items-center justify-between gap-3">
      {name ? (
        <span className="flex min-w-0 items-center gap-1 rounded-full bg-text py-1 pr-1 pl-3 text-13 font-medium text-bg">
          <span className="truncate" data-testid="lift-filter">
            {name}
          </span>
          <button
            type="button"
            aria-label={`Show every session, not only ${name}`}
            onClick={() => setLift(null)}
            className="-my-2 flex size-11 shrink-0 items-center justify-center rounded-full"
          >
            <X aria-hidden className="size-4" />
          </button>
        </span>
      ) : (
        <span />
      )}
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        {name ? "Change lift" : "By lift"}
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="Show one lift">
        <ListGroup>
          {lifts.map((l) => (
            <ListRow
              key={l.exerciseId}
              title={getExercise(l.exerciseId, data.customExercises)?.name ?? l.exerciseId}
              trailing={<span className="font-mono text-13">{l.trend.sessions.length}</span>}
              chevron={false}
              onClick={() => {
                setLift(l.exerciseId);
                setOpen(false);
              }}
            />
          ))}
        </ListGroup>
      </Sheet>
    </div>
  );
}
