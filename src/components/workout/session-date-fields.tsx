"use client";

import { useState } from "react";
import { NumberField } from "@/components/ui/number-field";
import { TextField } from "@/components/ui/text-field";
import { SESSION_MAX_MINUTES, SESSION_MIN_MINUTES, windowProblem, type SessionWindow, type Timestamp } from "@/domain";

const pad = (n: number) => String(n).padStart(2, "0");
/** "2026-11-27" in local time, for `<input type="date">`. */
export const dateValue = (t: Timestamp) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/** "18:05" in local time, for `<input type="time">`. */
export const timeValue = (t: Timestamp) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Local date and time inputs back to a timestamp; null while either is incomplete. */
export function fromInputs(date: string, time: string): Timestamp | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const tm = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!dm || !tm) return null;
  return new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), Number(tm[1]), Number(tm[2])).getTime();
}

const PROBLEM: Record<NonNullable<ReturnType<typeof windowProblem>>, string> = {
  future: "That ends in the future. Pick a time that has passed.",
  too_short: `A session is at least ${SESSION_MIN_MINUTES} minutes.`,
  too_long: `A session is at most ${SESSION_MAX_MINUTES / 60} hours.`,
  too_old: "Sessions can be logged up to a year back.",
};

export interface SessionDateState {
  date: string;
  time: string;
  minutes: number | null;
}

/** The form state for a session's date, start time and length (minutes). */
export function useSessionDate(initial: SessionWindow) {
  return useState<SessionDateState>(() => ({ date: dateValue(initial.startedAt), time: timeValue(initial.startedAt), minutes: Math.round(initial.durationMin) }));
}

/** The window the fields describe and what is wrong with it (null when fine) as of `now`. */
export function sessionWindowOf(s: SessionDateState, now: Timestamp): { window: SessionWindow | null; problem: string | null } {
  const start = fromInputs(s.date, s.time);
  if (start == null) return { window: null, problem: "Enter a date and a start time." };
  const window = { startedAt: start, durationMin: s.minutes ?? 0 };
  const p = windowProblem(window, now);
  return { window: p ? null : window, problem: p ? PROBLEM[p] : null };
}

/**
 * Date, start time and length of a session — "Change date" at Finish and "Log a past workout".
 * Native date and time pickers; 16 px inputs. `showDuration` is off where the length comes later
 * (starting a past session: its length is asked at Finish).
 */
export function SessionDateFields({
  value,
  onChange,
  now,
  problem,
  showDuration = true,
}: {
  value: SessionDateState;
  onChange: (v: SessionDateState) => void;
  now: Timestamp;
  problem: string | null;
  showDuration?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Date" type="date" max={dateValue(now)} value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} />
        <TextField label="Start" type="time" value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} />
      </div>
      {showDuration ? (
        // No min or max here: a length out of range stays as typed and the problem below says why
        // (clamping it silently would log a length the lifter never entered).
        <NumberField label="Length" unit="min" integer value={value.minutes} onValueChange={(m) => onChange({ ...value, minutes: m })} />
      ) : null}
      {problem ? (
        <p role="alert" className="text-13 text-danger-ink">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

