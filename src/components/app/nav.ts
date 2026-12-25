import { ChartLine, CircleUserRound, Dumbbell, Egg, Sun, type LucideIcon } from "lucide-react";
import { enabledCategories, scoringOf, type Preferences } from "@/domain";

export interface Destination {
  href: string;
  label: string;
  icon: LucideIcon;
  /** True when `pathname` belongs to this destination. */
  match: (pathname: string) => boolean;
}

const under = (base: string) => (p: string) => p === base || p.startsWith(`${base}/`);

/** The top-level destinations, in tab order. */
export const DESTINATIONS: Destination[] = [
  { href: "/app", label: "Today", icon: Sun, match: (p) => p === "/app" || p.startsWith("/app/coach") },
  { href: "/app/train", label: "Train", icon: Dumbbell, match: under("/app/train") },
  { href: "/app/protein", label: "Protein", icon: Egg, match: under("/app/protein") },
  { href: "/app/progress", label: "Progress", icon: ChartLine, match: under("/app/progress") },
  { href: "/app/you", label: "You", icon: CircleUserRound, match: under("/app/you") },
];

/**
 * The destinations for this person: Protein only while nutrition counts for them (`/app/you/score`
 * switches it). All of them until their preferences have loaded.
 */
export function destinationsFor(prefs: Pick<Preferences, "scoring"> | null | undefined): Destination[] {
  const nutrition = !prefs || enabledCategories(scoringOf(prefs)).includes("nutrition");
  return nutrition ? DESTINATIONS : DESTINATIONS.filter((d) => d.href !== "/app/protein");
}

/** Routes that render full-screen, without the tab bar or rail. */
export function isChromeless(pathname: string): boolean {
  return (
    under("/app/train/session")(pathname) ||
    under("/app/onboarding")(pathname) ||
    ["/app/train/cardio/live", "/app/train/stability/play"].includes(pathname)
  );
}

/** Routes reachable before onboarding is complete. */
export function isGateExempt(pathname: string): boolean {
  return under("/app/onboarding")(pathname) || under("/app/dev")(pathname);
}
