import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Dumbbell,
  Flower2,
  TrendingDown,
  Trophy,
  Minus,
  Award,
} from "lucide-react";
import { CoachEntry } from "@/components/coach";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { SectionHeader } from "@/components/ui/section-header";
import {
  getExercise,
  formatDistance,
  type DistanceUnit,
  type InsightKind,
  type MassUnit,
  type ProgressionInsight,
  type Timestamp,
} from "@/domain";
import { fmtMinutes, fmtRelativeDay, fmtVolume } from "@/components/progress/format";
import type { SessionItem } from "@/components/progress/sessions";

const INSIGHT_ICON: Record<InsightKind, React.ReactNode> = {
  pr: <Trophy />,
  increase: <ArrowUpRight />,
  deload: <TrendingDown />,
  plateau: <Minus />,
  milestone: <Award />,
};

export function InsightsList({
  insights,
  custom,
}: {
  insights: ProgressionInsight[];
  custom?: Parameters<typeof getExercise>[1];
}) {
  if (insights.length === 0) return null;
  // A stalled lift is the question people bring to a coach: offer it, already asked.
  const stuck = insights.find((i) => i.kind === "plateau" || i.kind === "deload");
  const stuckName = stuck ? (getExercise(stuck.exerciseId, custom)?.name ?? stuck.title) : null;
  return (
    <section aria-labelledby="insights-heading">
      <SectionHeader title={<span id="insights-heading">Progression</span>} />
      <ListGroup>
        {insights.map((i) => (
          <ListRow
            key={`${i.kind}-${i.exerciseId}`}
            href={`/app/train/exercises/${i.exerciseId}`}
            leading={INSIGHT_ICON[i.kind]}
            title={getExercise(i.exerciseId, custom)?.name ?? i.title}
            description={
              <>
                <span className="block text-text">{i.title}</span>
                <span className="block">{i.detail}</span>
              </>
            }
          />
        ))}
      </ListGroup>
      {stuck && stuckName ? (
        <CoachEntry
          variant="row"
          className="mt-2 px-1"
          title={
            stuck.kind === "plateau"
              ? `Why has my ${stuckName} stalled?`
              : `Do I need a deload on ${stuckName}?`
          }
          prompt={
            stuck.kind === "plateau"
              ? `My ${stuckName} has stalled (${stuck.detail}). What should I change?`
              : `Credo suggests backing off on ${stuckName} (${stuck.detail}). Should I deload, and how?`
          }
        />
      ) : null}
    </section>
  );
}

export const SESSION_ICON = {
  strength: <Dumbbell />,
  cardio: <Activity />,
  mobility: <Flower2 />,
} as const;

export function sessionSummary(
  item: SessionItem,
  unit: MassUnit,
  distanceUnit: DistanceUnit,
): string {
  if (item.kind === "strength") {
    const parts = [`${item.sets} sets`];
    if (item.volumeKg > 0) parts.push(fmtVolume(item.volumeKg, unit));
    if (item.durationS) parts.push(fmtMinutes(item.durationS));
    return parts.join(" · ");
  }
  if (item.kind === "cardio") {
    const parts = [fmtMinutes(item.durationS)];
    if (item.distanceM) parts.push(formatDistance(item.distanceM, distanceUnit));
    return parts.join(" · ");
  }
  return fmtMinutes(item.durationS);
}

export function RecentActivity({
  items,
  now,
  unit,
  distanceUnit,
}: {
  items: SessionItem[];
  now: Timestamp;
  unit: MassUnit;
  distanceUnit: DistanceUnit;
}) {
  return (
    <section aria-labelledby="recent-heading">
      <SectionHeader
        title={<span id="recent-heading">Recent activity</span>}
        action={
          items.length > 0 ? (
            <Link
              href="/app/progress/history"
              className="flex min-h-11 items-center px-2 font-medium text-text-2 hover:text-text"
            >
              See all
            </Link>
          ) : undefined
        }
      />
      {items.length === 0 ? (
        <p className="rounded-card border border-dashed border-border px-4 py-5 text-15 text-text-2">
          Nothing logged yet. Your workouts, cardio and mobility sessions will show up here.
        </p>
      ) : (
        <ListGroup>
          {items.map((s) => (
            <ListRow
              key={s.id}
              href={`/app/progress/history/${s.id}`}
              leading={SESSION_ICON[s.kind]}
              title={s.title}
              description={sessionSummary(s, unit, distanceUnit)}
              trailing={<span className="text-13">{fmtRelativeDay(s.at, now)}</span>}
            />
          ))}
        </ListGroup>
      )}
    </section>
  );
}
