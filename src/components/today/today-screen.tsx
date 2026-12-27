"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, X } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { CredoMark } from "@/components/app/credo-mark";
import { ScoreRing } from "@/components/charts/score-ring";
import { coachHref } from "@/components/coach";
import { ShareButton } from "@/components/share";
import { IconButton } from "@/components/ui/icon-button";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useUserData } from "@/data/hooks";
import {
  ageFrom,
  currentProteinTargetG,
  dayKey,
  dayProtein,
  lastStrengthSession,
  maxHeartRate,
  nextSession,
  nextTimeSteps,
  progressionInsights,
  sessionOutcome,
  sessionsThisWeek,
  strengthBreakdown,
  trainingStreakWeeks,
  upcomingPrescriptions,
  weakestPillar,
  weekSessionsPlan,
  weekOverWeekDelta,
  weeklyZone2Minutes,
  type Pillar,
} from "@/domain";
import { useNow, useScores, useUnits } from "@/lib/app-hooks";
import { useFeatures } from "@/lib/features";
import { plannedSessionsPerWeek, upcomingSessions } from "@/lib/session-plan";
import { fmtLongDate, greeting } from "@/components/progress/format";
import { pillarLever } from "@/components/progress/levers";
import { PillarCards, type PillarCardData } from "./pillar-cards";
import { DailyCheckin } from "@/components/checkin/daily-checkin";
import { WeekStrip } from "@/components/train/week-strip";
import { isPillar } from "@/components/progress/pillar-meta";
import { SessionCard } from "./session-card";
import { WeekCard } from "./week-card";
import { TodayLinks } from "./lists";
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
  // No way into the coach where the server has none.
  const { ai } = useFeatures();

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
    // The same built sessions (rotation, favourites, loads) and estimates as the Train hub.
    const weekPlan = weekSessionsPlan(data, now);
    const sessions = next ? upcomingSessions(data, next, weekPlan, Math.floor(now / 60_000) * 60_000) : [];
    const weakest = weakestPillar(scores);
    const allScored = scores.enabled.every((c) => scores.categories[c].score != null);
    const flagged: Pillar | null = weakest;

    // One cell per category that counts for this person.
    const pillars: PillarCardData[] = scores.enabled.map((p) => {
      const s = scores.categories[p];
      return {
        pillar: p,
        score: s.score,
        tier: s.label,
        delta: delta[p],
        weakest: flagged === p && !(!allScored && s.score == null),
        lever: isPillar(p) ? pillarLever(p, scores.pillars[p], p === "strength" ? strength.subscores : undefined) : undefined,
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

    // One build of the upcoming plan days behind every "next time": the last session's steps
    // (the same as its summary) and the increase notes in the sheet.
    const upcoming = upcomingPrescriptions(data, now);
    const last = lastStrengthSession(data, now);
    const lastOutcome = last ? sessionOutcome(data, last.workoutId, { asOf: now, upcoming }) : null;
    return {
      // Nothing scored and nothing logged yet: the first Today after onboarding.
      fresh:
        pillars.every((x) => x.score == null) &&
        !data.workouts.some((w) => w.deletedAt == null) &&
        !data.cardioSessions.some((c) => c.deletedAt == null) &&
        !data.proteinEntries.some((e) => e.deletedAt == null),
      delta,
      pillars,
      // One nudge: the weakest pillar's lever, or how to earn a first score.
      nudge:
        scores.credo != null
          ? flagged
            ? (pillars.find((x) => x.pillar === flagged)?.lever ?? null)
            : null
          : (pillars.find((x) => x.score == null && x.lever)?.lever ?? null),
      next,
      plan: sessions[0] ?? null,
      sessions,
      active,
      doneToday,
      warmupPrompt:
        (data.preferences?.warmupBeforeWorkout ?? true) &&
        !!next &&
        !doneToday &&
        !warmedToday &&
        !active?.warmupDone,
      week,
      weekPlan,
      planned,
      zone2,
      zone2Target,
      proteinToday,
      proteinTarget,
      todayKey,
      trainingStreak: trainingStreakWeeks(data, now),
      insights: progressionInsights(data, now, { unit: units.mass, upcoming }),
      steps: lastOutcome ? nextTimeSteps(lastOutcome.exercises) : [],
      last,
    };
  }, [data, loading, scores, now, units.mass]);

  const name = data.profile?.name?.trim();

  return (
    <Screen>
      <PageHeader
        eyebrow={fmtLongDate(now)}
        title={name ? `${greeting(now)}, ${name}` : greeting(now)}
        actions={
          <div className="flex items-center">
            {ai ? <IconButton href={coachHref()} label="Ask your coach" icon={<CredoMark size={20} />} /> : null}
            {fullScore && scores?.credo != null && model ? (
              <ShareButton
                target={{ kind: "score", scores, delta: model.delta.credo }}
                label="Share your Credo Score"
              />
            ) : null}
          </div>
        }
      />
      {!model || !scores ? (
        <TodaySkeleton />
      ) : (
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:gap-x-6 lg:gap-y-6">
          <TrialBanner className="lg:col-span-2" />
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
                size={196}
                pillars={Object.fromEntries(
                  scores.enabled.map((c) => [
                    c,
                    { score: fullScore || c === "strength" ? scores.categories[c].score : null, weight: scores.shares[c] },
                  ]),
                )}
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
            {model.fresh ? (
              // A brand-new user: no empty pillar boxes and no how-to, one line, then the session.
              <p className="mt-1 text-15 text-text-2 lg:mt-0 lg:flex-1">
                Your first session starts your score.
              </p>
            ) : (
              <div className="mt-4 w-full lg:mt-0 lg:flex-1">
                <PillarCards
                  pillars={
                    pillarScores
                      ? model.pillars
                      : model.pillars.map((p) => ({ ...p, weakest: false }))
                  }
                  locked={pillarScores ? undefined : scores.enabled.filter((c) => c !== "strength")}
                />
                {model.nudge && (pillarScores || scores.credo == null) ? (
                  <Nudge lever={model.nudge} />
                ) : null}
              </div>
            )}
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

          <WeekStrip
            week={model.weekPlan}
            upcoming={model.sessions}
            workouts={data.workouts}
            custom={data.customExercises}
            hideNext={model.active ? model.active.programDayId === model.next?.day.id : !model.doneToday && model.week.strength < model.planned}
            from="/app"
            streak={model.trainingStreak}
            className="min-w-0 lg:col-span-2"
          />

          <DailyCheckin enabled={scores.enabled} metrics={data.bodyMetrics} today={model.todayKey} className="lg:col-span-2" />

          <TodayLinks
            insights={model.insights}
            steps={model.steps}
            last={model.last}
            now={now}
            unit={units.mass}
            custom={data.customExercises}
          />

          <WeekCard
            enabled={scores.enabled}
            zone2={model.zone2}
            zone2Target={model.zone2Target}
            proteinToday={model.proteinToday}
            proteinTarget={model.proteinTarget}
            todayKey={model.todayKey}
          />
        </div>
      )}
    </Screen>
  );
}

const NUDGE_KEY = "credo.today.nudge-dismissed";

/** One line: the single thing that would move the score most. Dismissed until it changes. */
function Nudge({ lever }: { lever: { action: string; href: string } }) {
  // Hidden until browser storage has been read, so a dismissed nudge never flashes.
  const [dismissed, setDismissed] = useState<string | null>(lever.action);
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(NUDGE_KEY);
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser storage after hydration
    setDismissed(stored);
  }, []);
  if (dismissed === lever.action) return null;
  return (
    <div className="mt-2 flex items-center rounded-card border border-border bg-surface-2 pl-4">
      <Link
        href={lever.href}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-15 text-text"
      >
        <span className="min-w-0 flex-1 truncate">{lever.action.replace(/\.$/, "")}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-text-3" />
      </Link>
      <IconButton
        label="Dismiss"
        icon={<X />}
        className="text-text-3"
        onClick={() => {
          setDismissed(lever.action);
          try {
            window.localStorage.setItem(NUDGE_KEY, lever.action);
          } catch {}
        }}
      />
    </div>
  );
}

function TodaySkeleton() {
  return (
    <div aria-hidden className="flex flex-col items-center gap-8">
      <Skeleton className="size-[196px] rounded-full" />
      <Skeleton className="h-22 w-full rounded-card" />
      <Skeleton className="h-48 w-full rounded-card" />
    </div>
  );
}
