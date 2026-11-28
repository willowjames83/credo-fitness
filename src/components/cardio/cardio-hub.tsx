"use client";

import { useNow } from "@/lib/app-hooks";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Pencil, Play } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { Badge, Button, Card, SectionHeader, Sheet, Skeleton } from "@/components/ui";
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
import { Vo2Card, vo2Summary } from "./vo2-card";

/** Train · Cardio: "How is my Zone 2 this week? Start a session." Then guided sessions, zones, VO₂ max, recent. */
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
  const [sheet, setSheet] = useState<"zones" | "vo2" | null>(null);

  const sessions = data.cardioSessions;
  const plan = useMemo(
    () => weeklyCardioPlan(sessions, { asOf: now, maxHr: ctx.maxHr, targetMinutes: ctx.targetMin }),
    [sessions, now, ctx.maxHr, ctx.targetMin],
  );
  const zoneSeconds = useMemo(
    () => weeklyZoneMinutes(sessions, { asOf: now, maxHr: ctx.maxHr, mode: "calendar" }).map((m) => m * 60) as ZoneSeconds,
    [sessions, now, ctx.maxHr],
  );
  const lastType: CardioType = useMemo(() => [...sessions].sort((a, b) => b.startedAt - a.startedAt)[0]?.type ?? "run", [sessions]);
  const cardio = scores?.pillars.cardio;
  // Free: logging, the plain timer and steady Zone 2; guided protocols and the score are Pro.
  const guided = useCan("guided_cardio");
  const pillarScores = useCan("pillar_scores");
  const vo2 = vo2Summary(data, now, ctx.age);

  const openStart = (p: CardioProtocol) => {
    setStartProtocol(p);
    setStartOpen(true);
  };

  return (
    <Screen>
      <div className="flex flex-col gap-8">
        <ResumeBanner />

        <section aria-labelledby="cardio-week" className="flex flex-col gap-3">
          <Card padding="md" className="flex flex-col gap-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 id="cardio-week" className="label-caps text-text-2">
                  Zone 2 · this week
                </h2>
                <p className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-72 leading-none font-medium tracking-[-0.04em]" data-testid="zone2-minutes">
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
                size={80}
                tone="cardio"
                label={`Zone 2: ${plan.zone2Minutes} of ${plan.targetMinutes} minutes this week`}
              >
                <span className="font-mono text-15 font-medium">
                  {Math.min(999, Math.round((plan.zone2Minutes / plan.targetMinutes) * 100))}%
                </span>
              </Ring>
            </div>

            <ZoneBar seconds={zoneSeconds} label="Time in heart-rate zones this week" />

            <p className="flex flex-wrap items-baseline gap-x-2 border-t border-border pt-3 text-13 text-text-2">
              <span>
                <span className="font-mono text-15 text-text">{plan.sessions}</span> {plan.sessions === 1 ? "session" : "sessions"}
                {plan.hardSessions > 0 ? ` (${plan.hardSessions} hard)` : ""}
              </span>
              <span aria-hidden className="text-text-3">
                ·
              </span>
              {pillarScores ? (
                <Link href="/app/progress/cardio" className="underline-offset-4 hover:underline">
                  Cardio score <span className="font-mono text-15 text-text">{cardio?.score ?? "—"}</span> {cardio?.label}
                </Link>
              ) : (
                <Link href="/app/progress/cardio" aria-label="Cardio score: with Pro" className="inline-flex items-baseline gap-1.5">
                  Cardio score <LockedValue className="text-15" />
                </Link>
              )}
            </p>
            <p className="text-15 text-pretty text-text" data-testid="cardio-suggestion">
              {plan.headline}
            </p>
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
            <Button variant="secondary" size="lg" leadingIcon={<Pencil />} onClick={() => setLogOpen(true)}>
              Log
            </Button>
          </div>
        </section>

        <section aria-labelledby="guided">
          <SectionHeader title={<span id="guided">Guided sessions</span>} />
          <ul className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
            {CARDIO_PROTOCOL_LIST.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => openStart(p.id)}
                  className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-surface-2"
                >
                  <span aria-hidden className={cn("h-8 w-1 shrink-0 rounded-full", p.targetZone ? ZONE_BG[p.targetZone - 1] : "bg-text-3")} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="text-15 font-semibold">{p.name}</span>
                      {p.zoneRange ? (
                        <span className="text-13 text-text-2">
                          Zone {p.zoneRange[0] === p.zoneRange[1] ? p.zoneRange[0] : `${p.zoneRange[0]}–${p.zoneRange[1]}`}
                        </span>
                      ) : null}
                      {isGuidedProtocol(p.id) ? <ProBadge feature="guided_cardio" /> : null}
                    </span>
                    <span className="block truncate text-13 text-text-2">{p.summary}</span>
                  </span>
                  <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <ul className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setSheet("zones")}
              className="flex min-h-13 w-full items-center gap-3 px-4 text-left active:bg-surface-2"
              data-testid="zones-row"
            >
              <span className="flex-1 text-15 font-medium">Heart-rate zones</span>
              <span className="text-13 text-text-2">
                max <span className="font-mono text-text">{ctx.maxHr}</span>
              </span>
              <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
            </button>
          </li>
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setSheet("vo2")}
              className="flex min-h-13 w-full items-center gap-3 px-4 text-left active:bg-surface-2"
              data-testid="vo2-row"
            >
              <span className="flex-1 text-15 font-medium">VO₂ max</span>
              <span className="text-13 text-text-2">
                {vo2.value !== null ? (
                  <>
                    <span className="font-mono text-text">{vo2.value.toFixed(1)}</span>
                    {vo2.pct !== null ? ` · ${ordinal(vo2.pct)} percentile` : ""}
                  </>
                ) : (
                  "Not measured"
                )}
              </span>
              <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
            </button>
          </li>
        </ul>

        <RecentCardio sessions={sessions} now={now} onLog={() => setLogOpen(true)} />
      </div>

      <Sheet open={sheet === "zones"} onOpenChange={(o) => setSheet(o ? "zones" : null)} title="Heart-rate zones">
        <ZonesTable />
      </Sheet>
      <Sheet open={sheet === "vo2"} onOpenChange={(o) => setSheet(o ? "vo2" : null)} title="VO₂ max">
        <Vo2Card now={now} age={ctx.age} maxHr={ctx.maxHr} bare />
      </Sheet>
      <StartSessionSheet open={startOpen} onOpenChange={setStartOpen} initialProtocol={startProtocol} defaultType={lastType} />
      <CardioSessionSheet
        open={logOpen}
        onOpenChange={setLogOpen}
        mode="manual"
        initial={{ type: lastType, protocol: "zone2", startedAt: now - 45 * 60_000, durationS: 0 }}
      />
    </Screen>
  );
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

function ZonesTable() {
  const { zones, maxHr, maxHrSource, age } = useCardioContext();
  return (
    <div className="flex flex-col gap-4" data-testid="zones-card">
      <div className="flex items-center justify-between gap-3">
        <p className="text-15 text-text-2">
          Max <span className="font-mono text-text">{maxHr}</span> bpm ·{" "}
          {maxHrSource === "override" ? "measured" : age !== null ? `predicted for age ${age}` : "age-predicted"}
        </p>
        <Button variant="ghost" size="sm" href="/app/you/targets" className="-mr-2">
          Change
        </Button>
      </div>
      <ol className="flex flex-col">
        {[...zones].reverse().map((z) => (
          <li key={z.zone} className="flex min-h-11 items-center gap-3 border-b border-border last:border-b-0">
            <span aria-hidden className={cn("h-6 w-1.5 rounded-full", ZONE_BG[z.zone - 1])} />
            <span className="w-7 font-mono text-15 font-medium">Z{z.zone}</span>
            <span className={cn("flex-1 text-15", z.zone === 2 ? "font-semibold" : "text-text-2")}>{ZONE_NAMES[z.zone - 1]}</span>
            <span className="font-mono text-15">
              {z.minBpm}–{z.maxBpm}
            </span>
          </li>
        ))}
      </ol>
    </div>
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
