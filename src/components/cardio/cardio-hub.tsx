"use client";

import { useNow } from "@/lib/app-hooks";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Compass, Pencil, Play } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { Badge, Button, Card, SectionHeader, Skeleton } from "@/components/ui";
import { Ring, ZoneBar } from "@/components/charts";
import { useUserData } from "@/data/hooks";
import { computeScores } from "@/domain/scoring/credo";
import { CARDIO_PROTOCOL_LIST, CARDIO_PROTOCOLS } from "@/domain/cardio/protocols";
import { activeElapsedS } from "@/domain/cardio/run-clock";
import { weeklyCardioPlan } from "@/domain/cardio/weekly-plan";
import { weeklyZoneMinutes, type ZoneSeconds } from "@/domain/cardio/zones";
import type { CardioProtocol, CardioType } from "@/domain/types";

import { cn } from "@/lib/cn";
import { isGuidedProtocol } from "@/lib/entitlements";
import { LockedValue, ProBadge } from "@/components/billing/pro-gate";
import { useCan } from "@/components/billing/use-entitlement";
import { LIVE_CARDIO_PATH, liveCardio } from "./live-state";
import { ACTIVITY_BY_ID, ZONE_BG, ZONE_NAMES } from "./meta";
import { formatClock, useTicker } from "./player-hooks";
import { RecentCardio } from "./recent-sessions";
import { CardioSessionSheet } from "./session-sheet";
import { StartSessionSheet } from "./start-sheet";
import { useCardioContext } from "./use-cardio-context";
import { useHydrated } from "./use-open-key";
import { Vo2Card } from "./vo2-card";

/** Train · Cardio: this week, guided sessions, zones, VO₂ max and recent sessions. */
export function CardioHub() {
  const { loading } = useUserData();
  // Everything here is browser data (IndexedDB) and the current time: render it after hydration.
  const hydrated = useHydrated();
  if (loading || !hydrated) {
    return (
      <Screen>
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading cardio">
          <Skeleton className="h-72 w-full rounded-card" />
          <Skeleton className="h-40 w-full rounded-card" />
        </div>
      </Screen>
    );
  }
  return <CardioHubContent />;
}

function CardioHubContent() {
  const { data } = useUserData();
  const now = useNow();
  const ctx = useCardioContext();
  const scores = useMemo(() => computeScores(data, now), [data, now]);
  const [startOpen, setStartOpen] = useState(false);
  const [startProtocol, setStartProtocol] = useState<CardioProtocol>("zone2");
  const [logOpen, setLogOpen] = useState(false);

  const sessions = data.cardioSessions;
  const plan = useMemo(
    () => weeklyCardioPlan(sessions, { asOf: now, maxHr: ctx.maxHr, targetMinutes: ctx.targetMin }),
    [sessions, now, ctx.maxHr, ctx.targetMin],
  );
  const zoneSeconds = useMemo(
    () =>
      weeklyZoneMinutes(sessions, { asOf: now, maxHr: ctx.maxHr, mode: "calendar" }).map(
        (m) => m * 60,
      ) as ZoneSeconds,
    [sessions, now, ctx.maxHr],
  );
  const lastType: CardioType = useMemo(
    () => [...sessions].sort((a, b) => b.startedAt - a.startedAt)[0]?.type ?? "run",
    [sessions],
  );
  const cardio = scores?.pillars.cardio;
  // Free: logging, the plain timer and steady Zone 2; guided protocols and the score are Pro.
  const guided = useCan("guided_cardio");
  const pillarScores = useCan("pillar_scores");

  const openStart = (p: CardioProtocol) => {
    setStartProtocol(p);
    setStartOpen(true);
  };

  return (
    <Screen>
      <div className="flex flex-col gap-8">
        <ResumeBanner />

        <section aria-labelledby="cardio-week" className="flex flex-col gap-3">
          <Card padding="lg" className="flex flex-col gap-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 id="cardio-week" className="label-caps text-text-2">
                  Zone 2 · this week
                </h2>
                <p className="mt-2 flex items-baseline gap-2">
                  <span
                    className="font-mono text-72 leading-none font-medium tracking-[-0.04em]"
                    data-testid="zone2-minutes"
                  >
                    {plan.zone2Minutes}
                  </span>
                  <span className="font-mono text-15 text-text-2">/ {plan.targetMinutes} min</span>
                </p>
                <p className="mt-2 text-15 text-text-2">
                  {plan.status === "done"
                    ? "Target reached"
                    : `${plan.remainingMinutes} min to go · ${plan.daysLeft === 1 ? "last day" : `${plan.daysLeft} days left`}`}
                </p>
              </div>
              <Ring
                value={plan.zone2Minutes}
                max={plan.targetMinutes}
                size={88}
                tone="cardio"
                label={`Zone 2: ${plan.zone2Minutes} of ${plan.targetMinutes} minutes this week`}
              >
                <span className="font-mono text-17 font-medium">
                  {Math.min(999, Math.round((plan.zone2Minutes / plan.targetMinutes) * 100))}%
                </span>
              </Ring>
            </div>

            <ZoneBar seconds={zoneSeconds} label="Time in heart-rate zones this week" />

            <dl className="grid grid-cols-2 gap-4 border-t border-border pt-4">
              <div className="flex flex-col gap-1">
                <dt className="label-caps text-text-2">Sessions</dt>
                <dd className="font-mono text-22 font-medium">
                  {plan.sessions}
                  {plan.hardSessions > 0 ? (
                    <span className="ml-1.5 font-sans text-13 font-normal text-text-2">
                      incl. {plan.hardSessions} hard
                    </span>
                  ) : null}
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="label-caps text-text-2">Cardio score</dt>
                <dd className="flex items-baseline gap-2">
                  {pillarScores ? (
                    <>
                      <Link
                        href="/app/progress/cardio"
                        className="font-mono text-22 font-medium underline-offset-4 hover:underline"
                      >
                        {cardio?.score ?? "—"}
                      </Link>
                      <span className="text-13 text-text-2">{cardio?.label}</span>
                    </>
                  ) : (
                    <Link
                      href="/app/progress/cardio"
                      aria-label="Cardio score: with Pro"
                      className="flex min-h-8 items-center"
                    >
                      <LockedValue className="text-17" />
                    </Link>
                  )}
                </dd>
              </div>
            </dl>

            <div className="flex gap-3 rounded-control bg-surface-2 p-4">
              <Compass aria-hidden className="mt-0.5 size-5 shrink-0 text-cardio-ink" />
              <p className="text-15 text-pretty" data-testid="cardio-suggestion">
                {plan.headline}
              </p>
            </div>
          </Card>

          <div className="grid grid-cols-[1.4fr_1fr] gap-2">
            <Button
              variant="ember"
              size="lg"
              leadingIcon={<Play />}
              onClick={() => {
                const suggested = plan.suggestions[0]?.protocol ?? "zone2";
                openStart(guided || !isGuidedProtocol(suggested) ? suggested : "zone2");
              }}
            >
              Start session
            </Button>
            <Button
              variant="secondary"
              size="lg"
              leadingIcon={<Pencil />}
              onClick={() => setLogOpen(true)}
            >
              Log
            </Button>
          </div>
        </section>

        <section aria-labelledby="guided">
          <SectionHeader title={<span id="guided">Guided sessions</span>} />
          <ul className="flex flex-col gap-2">
            {CARDIO_PROTOCOL_LIST.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => openStart(p.id)}
                  className="flex w-full items-center gap-4 rounded-card border border-border bg-surface p-4 text-left transition-colors duration-150 hover:border-border-strong/50 active:bg-surface-2"
                >
                  <span
                    aria-hidden
                    className="flex h-10 w-1.5 shrink-0 overflow-hidden rounded-full bg-surface-2"
                  >
                    <span
                      className={cn(
                        "w-full",
                        p.targetZone ? ZONE_BG[p.targetZone - 1] : "bg-text-3",
                      )}
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="text-17 font-semibold">{p.name}</span>
                      {isGuidedProtocol(p.id) ? <ProBadge feature="guided_cardio" /> : null}
                      {p.zoneRange ? (
                        <span className="text-13 text-text-2">
                          Zone{" "}
                          {p.zoneRange[0] === p.zoneRange[1]
                            ? p.zoneRange[0]
                            : `${p.zoneRange[0]}–${p.zoneRange[1]}`}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-13 text-text-2">{p.summary}</span>
                    <span className="mt-1.5 block text-13 text-text-3 italic">{p.feel[0]}</span>
                  </span>
                  <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <div className="grid gap-8 lg:grid-cols-2 lg:gap-4">
          <ZonesCard />
          <Vo2Card now={now} age={ctx.age} maxHr={ctx.maxHr} />
        </div>

        <RecentCardio
          sessions={sessions}
          maxHr={ctx.maxHr}
          now={now}
          onLog={() => setLogOpen(true)}
        />
      </div>

      <StartSessionSheet
        open={startOpen}
        onOpenChange={setStartOpen}
        initialProtocol={startProtocol}
        defaultType={lastType}
      />
      <CardioSessionSheet
        open={logOpen}
        onOpenChange={setLogOpen}
        mode="manual"
        initial={{ type: lastType, protocol: "zone2", startedAt: now - 45 * 60_000, durationS: 0 }}
      />
    </Screen>
  );
}

function ZonesCard() {
  const { zones, maxHr, maxHrSource, age } = useCardioContext();
  return (
    <Card padding="lg" className="flex flex-col gap-4" data-testid="zones-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="label-caps text-text-2">Heart-rate zones</h2>
          <p className="mt-1 text-13 text-text-2">
            Max <span className="font-mono text-text">{maxHr}</span> bpm ·{" "}
            {maxHrSource === "override"
              ? "measured"
              : age !== null
                ? `predicted for age ${age}`
                : "age-predicted"}
          </p>
        </div>
        <Button variant="ghost" size="sm" href="/app/you/targets">
          Change
        </Button>
      </div>
      <ol className="flex flex-col">
        {[...zones].reverse().map((z) => (
          <li
            key={z.zone}
            className="flex min-h-11 items-center gap-3 border-b border-border last:border-b-0"
          >
            <span aria-hidden className={cn("h-6 w-1.5 rounded-full", ZONE_BG[z.zone - 1])} />
            <span className="w-7 font-mono text-15 font-medium">Z{z.zone}</span>
            <span className={cn("flex-1 text-15", z.zone === 2 ? "font-semibold" : "text-text-2")}>
              {ZONE_NAMES[z.zone - 1]}
            </span>
            <span className="font-mono text-15">
              {z.minBpm}–{z.maxBpm}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** Shown while a guided session is running in the background. */
function ResumeBanner() {
  const live = liveCardio.useValue();
  const now = useTicker(!!live && !live.clock.pausedAt, 1000);
  if (!live) return null;
  const def = CARDIO_PROTOCOLS[live.protocol];
  const paused = live.clock.pausedAt !== null || live.endedAt !== null;
  return (
    <Link
      href={LIVE_CARDIO_PATH}
      className="flex min-h-16 items-center gap-3 rounded-card border border-cardio/40 bg-cardio-tint px-4 py-3 transition-transform active:scale-[0.99]"
      data-testid="cardio-resume"
    >
      <span aria-hidden className="relative flex size-2.5">
        {!paused ? (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-cardio opacity-60 motion-reduce:hidden" />
        ) : null}
        <span className="relative inline-flex size-2.5 rounded-full bg-cardio" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-15 font-semibold text-text">
          {live.endedAt
            ? "Session finished, not saved"
            : paused
              ? "Session paused"
              : "Session in progress"}
        </span>
        <span className="block truncate text-13 text-text-2">
          {def.name} · {ACTIVITY_BY_ID[live.type].label} ·{" "}
          <span className="font-mono">
            {formatClock(activeElapsedS(live.clock, live.endedAt ?? now))}
          </span>
        </span>
      </span>
      <Badge tone="cardio">{live.endedAt ? "Save" : "Resume"}</Badge>
    </Link>
  );
}
