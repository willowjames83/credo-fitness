"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronRight } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { ScoreRing } from "@/components/charts/score-ring";
import { CoachEntry } from "@/components/coach";
import { ShareButton } from "@/components/share";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useUserData } from "@/data/hooks";
import {
  PILLAR_WEIGHTS,
  ageFrom,
  currentProteinTargetG,
  dayKey,
  dayProtein,
  maxHeartRate,
  nextSession,
  proteinStreakDays,
  regionRecovery,
  progressionInsights,
  sessionsThisWeek,
  strengthBreakdown,
  trainingStreakWeeks,
  weakestPillar,
  weekOverWeekDelta,
  weeklyZone2Minutes,
  type Pillar,
} from "@/domain";
import { useNow, useScores, useUnits } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { plannedSession, plannedSessionsPerWeek } from "@/lib/session-plan";
import { fmtLongDate, fmtSigned, greeting } from "@/components/progress/format";
import { pillarLever } from "@/components/progress/levers";
import { sessionItems } from "@/components/progress/sessions";
import { PillarCards, type PillarCardData } from "./pillar-cards";
import { SessionCard } from "./session-card";
import { WeekCard } from "./week-card";
import { RecoveryCard } from "./recovery-card";
import { InsightsList, RecentActivity } from "./lists";
import { TrialBanner, UpgradePrompt, useCan } from "@/components/billing";

export function TodayScreen() {
  const { data, loading } = useUserData();
  const scores = useScores();
  const now = useNow();
  const units = useUnits();
  // Free: the ring shows the Strength Score; other pillars keep their logged numbers.
  const fullScore = useCan("credo_score");
  const pillarScores = useCan("pillar_scores");
  const warmups = useCan("generated_warmups");

  const model = useMemo(() => {
    if (loading || !scores) return null;
    const delta = weekOverWeekDelta(data, now);
    const strength = strengthBreakdown(data, now, { unit: units.mass });
    const age = data.profile ? ageFrom(data.profile.birthYear, now) : 40;
    const maxHr = maxHeartRate(age, data.preferences?.maxHrOverride);
    const zone2 = weeklyZone2Minutes(
      data.cardioSessions.filter((c) => c.deletedAt == null),
      { asOf: now, maxHr, mode: "calendar" },
    );
    const zone2Target = data.preferences?.zone2TargetMinPerWeek || 150;
    const proteinTarget = currentProteinTargetG(data, now);
    const today = new Date(now);
    const todayKey = dayKey(now);
    const proteinToday = dayProtein(data.proteinEntries, todayKey);
    const week = sessionsThisWeek(data, now);
    const next = nextSession(data, now);
    const planned = plannedSessionsPerWeek(data, next);
    // The same built session (rotation, favourites, loads) and estimate as the Train hub.
    const plan = next ? plannedSession(data, next, Math.floor(now / 60_000) * 60_000) : null;
    const weakest = weakestPillar(scores);
    const allScored = Object.values(scores.pillars).every((p) => p.score != null);
    const flagged: Pillar | null = weakest;

    const pillars: PillarCardData[] = (
      ["strength", "cardio", "stability", "nutrition"] as const
    ).map((p) => {
      const s = scores.pillars[p];
      let metric: string;
      if (p === "strength") metric = `${week.strength} of ${planned} sessions this week`;
      else if (p === "cardio") metric = `${zone2} of ${zone2Target} Zone 2 min this week`;
      else if (p === "stability") {
        const core = s.components.find((c) => c.key === "core");
        metric = `${week.mobility} mobility this week${core ? ` · core ${core.score}%` : ""}`;
      } else
        metric =
          proteinTarget > 0
            ? `${Math.round(proteinToday)} of ${proteinTarget} g protein today`
            : "Protein today";
      return {
        pillar: p,
        score: s.score,
        tier: s.label,
        delta: delta[p],
        metric,
        weakest: flagged === p && !(!allScored && s.score == null),
        lever: pillarLever(p, s, p === "strength" ? strength.subscores : undefined),
      };
    });

    const active = data.workouts.find((w) => w.deletedAt == null && w.status === "active") ?? null;
    const doneToday = data.workouts.some(
      (w) =>
        w.deletedAt == null &&
        w.status === "completed" &&
        new Date(w.startedAt).toDateString() === today.toDateString(),
    );
    const warmedToday = data.mobilitySessions.some(
      (m) =>
        m.deletedAt == null &&
        m.kind === "warmup" &&
        new Date(m.startedAt).toDateString() === today.toDateString(),
    );

    return {
      delta,
      pillars,
      weakestLever: flagged ? pillars.find((x) => x.pillar === flagged)!.lever : null,
      firstUnscored: pillars.find((x) => x.score == null) ?? null,
      next,
      plan,
      active,
      doneToday,
      warmupPrompt:
        (data.preferences?.warmupBeforeWorkout ?? true) &&
        !!next &&
        !doneToday &&
        !warmedToday &&
        !active?.warmupDone,
      week,
      planned,
      zone2,
      zone2Target,
      proteinToday,
      proteinTarget,
      todayKey,
      trainingStreak: trainingStreakWeeks(data, now),
      proteinStreak: proteinStreakDays(data, now),
      recovery: regionRecovery(data.workouts, now, { custom: data.customExercises }),
      insights: progressionInsights(data, now, { unit: units.mass }).slice(0, 3),
      recent: sessionItems(data).slice(0, 3),
    };
  }, [data, loading, scores, now, units.mass]);

  const name = data.profile?.name?.trim();

  return (
    <Screen>
      <PageHeader
        eyebrow={fmtLongDate(now)}
        title={name ? `${greeting(now)}, ${name}` : greeting(now)}
        actions={
          !fullScore ? undefined : scores?.credo != null && model ? (
            <ShareButton
              target={{ kind: "score", scores, delta: model.delta.credo }}
              label="Share your Credo Score"
            />
          ) : (
            <span aria-hidden className="size-11" />
          )
        }
      />
      {!model || !scores ? (
        <TodaySkeleton />
      ) : (
        <div className="flex flex-col gap-10 lg:grid lg:grid-cols-2 lg:gap-x-6 lg:gap-y-10">
          <TrialBanner className="-mb-4 lg:col-span-2" />
          <section
            aria-label="Credo Score"
            className="flex flex-col items-center lg:col-span-2 lg:flex-row lg:items-center lg:gap-10"
          >
            <Link
              href="/app/progress"
              aria-label={
                fullScore
                  ? `Credo Score ${scores.credo ?? "not scored yet"}, ${scores.label}. Open progress`
                  : `Strength Score ${scores.pillars.strength.score ?? "not scored yet"}. Open progress`
              }
              className="group flex flex-col items-center rounded-card p-2 transition-transform duration-150 active:scale-[0.98]"
            >
              <ScoreRing
                score={fullScore ? scores.credo : scores.pillars.strength.score}
                tier={fullScore ? scores.label : "Strength Score"}
                size={236}
                pillars={{
                  strength: {
                    score: scores.pillars.strength.score,
                    weight: PILLAR_WEIGHTS.strength,
                  },
                  cardio: {
                    score: fullScore ? scores.pillars.cardio.score : null,
                    weight: PILLAR_WEIGHTS.cardio,
                  },
                  stability: {
                    score: fullScore ? scores.pillars.stability.score : null,
                    weight: PILLAR_WEIGHTS.stability,
                  },
                  nutrition: {
                    score: fullScore ? scores.pillars.nutrition.score : null,
                    weight: PILLAR_WEIGHTS.nutrition,
                  },
                }}
              />
              <ScoreDelta
                credo={fullScore ? scores.credo : scores.pillars.strength.score}
                delta={fullScore ? model.delta.credo : model.delta.strength}
              />
            </Link>
            {!fullScore ? (
              <UpgradePrompt
                feature="credo_score"
                variant="inline"
                description="Your full Credo Score adds cardio, stability and nutrition to your strength."
                className="mt-3 w-full lg:mt-0 lg:max-w-xs"
              />
            ) : null}
            {scores.credo == null ? (
              <p className="mt-2 max-w-xs text-center text-15 text-text-2 lg:hidden">
                Your score appears as you train. Every pillar you log adds to it.
              </p>
            ) : null}
            <div className="mt-8 w-full lg:mt-0 lg:flex-1">
              <PillarCards
                pillars={
                  pillarScores
                    ? model.pillars
                    : model.pillars.map((p) => ({ ...p, weakest: false }))
                }
                locked={pillarScores ? undefined : ["cardio", "stability", "nutrition"]}
              />
              {model.weakestLever && scores.credo != null && pillarScores ? (
                <WeakestCallout
                  pillar={model.pillars.find((p) => p.weakest)?.pillar ?? null}
                  lever={model.weakestLever}
                />
              ) : null}
            </div>
          </section>

          <SessionCard
            next={model.next}
            plan={model.plan}
            active={model.active}
            doneToday={model.doneToday}
            sessionsDone={model.week.strength}
            planned={model.planned}
            warmupPrompt={model.warmupPrompt && warmups}
          />

          <WeekCard
            sessions={model.week}
            planned={model.planned}
            zone2={model.zone2}
            zone2Target={model.zone2Target}
            proteinToday={model.proteinToday}
            proteinTarget={model.proteinTarget}
            todayKey={model.todayKey}
            trainingStreak={model.trainingStreak}
            proteinStreak={model.proteinStreak}
          />

          <RecoveryCard recovery={model.recovery} now={now} />
          <InsightsList insights={model.insights} custom={data.customExercises} />
          <RecentActivity
            items={model.recent}
            now={now}
            unit={units.mass}
            distanceUnit={units.distance}
          />
          <CoachEntry
            className="lg:col-span-2"
            description="Questions about your plan, a sore knee, or what to do today."
          />
        </div>
      )}
    </Screen>
  );
}

function ScoreDelta({ credo, delta }: { credo: number | null; delta: number | null }) {
  if (credo == null) return null;
  if (delta == null) return <p className="mt-1 text-13 text-text-3">First week scored</p>;
  const up = delta > 0;
  const down = delta < 0;
  return (
    <p
      className={cn(
        "mt-1 flex items-center gap-1 text-13",
        up ? "text-success-ink" : down ? "text-danger-ink" : "text-text-2",
      )}
    >
      {up ? (
        <ArrowUpRight aria-hidden className="size-3.5" />
      ) : down ? (
        <ArrowDownRight aria-hidden className="size-3.5" />
      ) : null}
      <span className="font-mono">{fmtSigned(delta)}</span>
      <span className="text-text-3">vs last week</span>
    </p>
  );
}

function WeakestCallout({
  pillar,
  lever,
}: {
  pillar: Pillar | null;
  lever: { action: string; href: string; why: string };
}) {
  if (!pillar) return null;
  return (
    <Link
      href={lever.href}
      className="mt-3 flex items-center gap-3 rounded-card border border-border bg-surface-2 px-4 py-3 transition-colors duration-150 hover:border-border-strong active:bg-surface"
    >
      <span className="min-w-0 flex-1">
        <span className="block label-caps text-text-2">Biggest lever</span>
        <span className="mt-0.5 block text-15 font-medium text-text">{lever.action}</span>
        <span className="block text-13 text-text-2">{lever.why}</span>
      </span>
      <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
    </Link>
  );
}

function TodaySkeleton() {
  return (
    <div aria-hidden className="flex flex-col items-center gap-8">
      <Skeleton className="size-[236px] rounded-full" />
      <div className="grid w-full grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32 rounded-card" />
        ))}
      </div>
      <Skeleton className="h-48 w-full rounded-card" />
    </div>
  );
}
