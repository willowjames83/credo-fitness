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
import { formatMass, getExercise, personalRecords } from "@/domain";
import { useNow, useUnits } from "@/lib/app-hooks";
import { SESSION_ICON, sessionSummary } from "@/components/today/lists";
import { fmtDate, fmtDayShort } from "./format";
import { filterSessions, groupByWeek, sessionItems, type SessionFilter } from "./sessions";

const PAGE_WEEKS = 8;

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
      {view === "sessions" ? <Sessions /> : <Records />}
    </Screen>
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
