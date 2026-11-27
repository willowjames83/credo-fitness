import { addDaysToKey, parseDayKey, type DayKey } from "@/domain";

const dayFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric",
});
const shortDayFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
});
const weekdayLetter = new Intl.DateTimeFormat("en-US", { weekday: "narrow" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/** "Today", "Yesterday", or "Wed, Nov 25". */
export function relativeDayLabel(day: DayKey, today: DayKey): string {
  if (day === today) return "Today";
  if (day === addDaysToKey(today, -1)) return "Yesterday";
  return shortDayFormat.format(parseDayKey(day));
}

/** "Friday, Nov 27". */
export function longDayLabel(day: DayKey): string {
  return dayFormat.format(parseDayKey(day));
}

export function weekdayInitial(day: DayKey): string {
  return weekdayLetter.format(parseDayKey(day));
}

/** "8:15 AM". */
export function timeLabel(ts: number): string {
  return timeFormat.format(ts);
}

/** `HH:mm` for <input type="time">. */
export function timeInputValue(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Combine a day and an `HH:mm` value into a timestamp. */
export function timestampAt(day: DayKey, hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const d = new Date(parseDayKey(day));
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d.getTime();
}

/** ½, 1, 1½, 2 */
export function servingsLabel(n: number): string {
  if (n === 0.5) return "½";
  if (n === 1.5) return "1½";
  return String(n);
}
