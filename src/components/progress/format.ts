/** Display formatting shared by Today and Progress. Pure; dates use the device's local time. */
import { dayKey, addDaysToKey, toDisplayMass, type MassUnit, type Timestamp } from "@/domain";

const DAY_SHORT = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
});
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const DATE_NO_YEAR = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "long" });
const LONG = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** "Fri 27 Nov". */
export const fmtDayShort = (t: Timestamp) => DAY_SHORT.format(t);
/** "Friday 27 November". */
export const fmtLongDate = (t: Timestamp) => LONG.format(t);
export const fmtTime = (t: Timestamp) => TIME.format(t);

/** "27 Nov", or "27 Nov 2025" when not in the current year. */
export function fmtDate(t: Timestamp, now: Timestamp): string {
  return new Date(t).getFullYear() === new Date(now).getFullYear()
    ? DATE_NO_YEAR.format(t)
    : DATE.format(t);
}

/** "Today", "Yesterday", "Wednesday" (within the week), else "27 Nov". */
export function fmtRelativeDay(t: Timestamp, now: Timestamp): string {
  const d = dayKey(t);
  const today = dayKey(now);
  if (d === today) return "Today";
  if (d === addDaysToKey(today, -1)) return "Yesterday";
  if (d > addDaysToKey(today, -7) && d < today) return WEEKDAY.format(t);
  return fmtDate(t, now);
}

/** "45 min", "1 h 05 min". */
export function fmtMinutes(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

/** Whole display units with thousands separators: "12,450". */
export function fmtNumber(n: number, decimals = 0): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: decimals, minimumFractionDigits: 0 });
}

/** Volume in the user's unit, rounded: "12,450 lb". */
export function fmtVolume(kg: number, unit: MassUnit): string {
  return `${fmtNumber(Math.round(toDisplayMass(kg, unit)))} ${unit}`;
}

/** Signed delta with a real minus sign: "+3", "−2", "0". */
export function fmtSigned(n: number, decimals = 0): string {
  const abs = Math.abs(n);
  const text = decimals ? abs.toFixed(decimals) : String(Math.round(abs));
  if (Number(text) === 0) return "0";
  return n > 0 ? `+${text}` : `−${text}`;
}

export function greeting(t: Timestamp): string {
  const h = new Date(t).getHours();
  if (h < 5) return "Good evening";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}
