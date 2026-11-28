"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { MINUTE, estimateSessionMinutes, type CustomExercise, type SessionWindow, type Timestamp, type Workout } from "@/domain";
import { now as clockNow } from "@/data/repo";
import { SessionDateFields, sessionWindowOf, useSessionDate } from "./session-date-fields";

const DAY_FMT = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
const TIME_FMT = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** "Yesterday · 18:00", "Tue 24 Nov · 07:30" for a session logged after the fact. */
export function fmtPastDay(t: Timestamp, now: Timestamp): string {
  const day = new Date(t);
  const today = new Date(now);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(today) - midnight(day)) / (24 * 60 * MINUTE));
  const label = days === 0 ? "Today" : days === 1 ? "Yesterday" : DAY_FMT.format(day);
  return `${label} · ${TIME_FMT.format(day)}`;
}

/**
 * "When was it?" at Finish: the date, start time and length (the estimate by default) the session
 * is saved with. Finishing moves the session and every set into that window (`moveSessionTo`).
 */
export function SessionDateSheet({
  open,
  onOpenChange,
  workout,
  custom,
  onFinish,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  workout: Workout;
  custom?: CustomExercise[];
  onFinish: (w: SessionWindow) => Promise<void>;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="When was it?" description="Records, streaks and weekly volume count it on this date.">
      {open ? <DateForm workout={workout} custom={custom} onFinish={onFinish} /> : null}
    </Sheet>
  );
}

function DateForm({ workout, custom, onFinish }: { workout: Workout; custom?: CustomExercise[]; onFinish: (w: SessionWindow) => Promise<void> }) {
  const [now] = useState(() => clockNow());
  const [estimate] = useState(() => Math.max(5, Math.round(estimateSessionMinutes(workout.exercises, { custom }))));
  const [value, setValue] = useSessionDate({ startedAt: workout.startedAt, durationMin: estimate });
  const [tried, setTried] = useState(false);
  // A problem shows once the lifter changed a field (a length under five minutes says so at once).
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const { window, problem } = sessionWindowOf(value, now);
  return (
    <div className="flex flex-col gap-5 pb-2">
      <SessionDateFields
        value={value}
        onChange={(v) => {
          setValue(v);
          setTouched(true);
        }}
        now={now}
        problem={tried || touched ? problem : null}
      />
      <Button
        variant="ember"
        size="lg"
        block
        loading={busy}
        onClick={async () => {
          setTried(true);
          if (!window) return;
          setBusy(true);
          try {
            await onFinish(window);
          } finally {
            setBusy(false);
          }
        }}
      >
        Finish workout
      </Button>
    </div>
  );
}
