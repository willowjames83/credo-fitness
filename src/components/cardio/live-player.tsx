"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Pause, Play, SkipForward, Square, Volume2, VolumeX } from "lucide-react";
import { Button, ConfirmDialog, EmptyState, IconButton } from "@/components/ui";
import {
  CARDIO_PROTOCOLS,
  segmentAt,
  type HrZone,
  type IntervalSegment,
} from "@/domain/cardio/protocols";
import {
  activeElapsedS,
  isSteadyPlan,
  pauseClock,
  planElapsedS,
  resumeClock,
  sessionDurationS,
  skipSegment,
  zoneSecondsForRun,
} from "@/domain/cardio/run-clock";
import { cn } from "@/lib/cn";
import { cue, soundPreference, unlockAudio } from "./cues";
import { liveCardio, planFor, type LiveCardio } from "./live-state";
import { ACTIVITY_BY_ID, ZONE_VAR } from "./meta";
import { PhaseRing } from "./phase-ring";
import { formatClock, formatCountdown, useTicker, useWakeLock } from "./player-hooks";
import { CardioSessionSheet, type SessionDraft } from "./session-sheet";
import { useCardioContext } from "./use-cardio-context";
import { useHydrated } from "./use-open-key";

const HUB = "/app/train/cardio";

const KIND_LABEL: Record<IntervalSegment["kind"], string> = {
  warmup: "Warm up",
  work: "Work",
  recover: "Recover",
  cooldown: "Cool down",
  steady: "Steady",
};

function zoneText(range: [HrZone, HrZone] | null): string | null {
  if (!range) return null;
  return range[0] === range[1] ? `Zone ${range[0]}` : `Zone ${range[0]}–${range[1]}`;
}

/** Full-screen guided timer for a running cardio session. */
export function CardioLivePlayer() {
  const live = liveCardio.useValue();
  const mounted = useHydrated();

  if (!mounted) return <div className="fixed inset-0 z-30 bg-bg" />;
  if (!live) {
    return (
      <div className="flex min-h-dvh items-center justify-center py-12">
        <EmptyState
          title="No session running"
          body="Start a guided session from Cardio and the timer runs here."
          action={<Button href={HUB}>Back to Cardio</Button>}
        />
      </div>
    );
  }
  return <Player live={live} />;
}

function Player({ live }: { live: LiveCardio }) {
  const router = useRouter();
  const { zones } = useCardioContext();
  const sound = soundPreference.useValue();
  const plan = useMemo(() => planFor(live), [live]);
  const def = CARDIO_PROTOCOLS[live.protocol];
  const steady = plan ? isSteadyPlan(plan) : true;
  const paused = live.clock.pausedAt !== null;
  const ended = live.endedAt !== null;
  const now = useTicker(!paused && !ended);
  const at = live.endedAt ?? now;
  // The save sheet shows whenever the session has ended, unless the user closed it.
  const [dismissed, setDismissed] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // The discard confirmation replaces the sheet (dialogs do not stack over the drawer).
  const sheetOpen = ended && !dismissed && !confirmDiscard;
  useWakeLock(!ended);

  const active = activeElapsedS(live.clock, at);
  const planT = planElapsedS(live.clock, at);
  const pos = plan ? segmentAt(plan, planT) : null;
  const seg = pos?.segment ?? null;
  const zone = (seg?.targetZone ?? def.targetZone) as HrZone | null;
  const range = seg?.zoneRange ?? def.zoneRange;
  const color: string = zone ? ZONE_VAR[zone - 1]! : "var(--text-3)";
  const hr = range ? `${zones[range[0] - 1]!.minBpm}–${zones[range[1] - 1]!.maxBpm}` : null;
  const targetS = steady ? (plan?.totalDurationS ?? 0) : 0;
  const rounds = plan?.segments.filter((s) => s.kind === "work").length ?? 0;
  const round = seg?.round ?? (seg && seg.kind === "cooldown" ? rounds : 0);

  const patch = (next: Partial<LiveCardio>) => liveCardio.set({ ...live, ...next });

  const end = (at: number) => patch({ clock: pauseClock(live.clock, at), endedAt: at });

  // Cues: segment changes, the last three seconds of a segment, the end of the plan.
  const lastIndex = useRef<number | null>(null);
  const lastBeep = useRef<number | null>(null);
  const steadyCued = useRef(false);
  useEffect(() => {
    if (!plan || ended || paused || !pos) return;
    if (!steady) {
      if (pos.done) {
        cue("finish", { title: "Session complete", body: "Save it while it's fresh." });
        // The session ended when the plan did, not when the tick noticed.
        const endAt = now - Math.max(0, planT - plan.totalDurationS) * 1000;
        end(Math.min(now, endAt));
        return;
      }
      if (lastIndex.current !== null && lastIndex.current !== pos.index) {
        const s = pos.segment;
        const zt = zoneText(s.zoneRange);
        cue("change", {
          title: `${KIND_LABEL[s.kind]} · ${formatClock(s.durationS)}`,
          body: [s.label, zt].filter(Boolean).join(" · "),
        });
      }
      lastIndex.current = pos.index;
      const left = Math.ceil(pos.remainingInSegmentS);
      if (left <= 3 && left >= 1 && pos.next && lastBeep.current !== left + pos.index * 10) {
        lastBeep.current = left + pos.index * 10;
        cue("countdown");
      }
    } else if (targetS > 0 && active >= targetS && !steadyCued.current) {
      steadyCued.current = true;
      if (active - targetS < 5)
        cue("finish", {
          title: "Target reached",
          body: `${Math.round(targetS / 60)} minutes done. Keep going or end the session.`,
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, pos?.index, ended, paused]);

  const draft: SessionDraft | undefined = ended
    ? {
        type: live.type,
        protocol: live.protocol,
        startedAt: live.clock.startedAt,
        durationS: sessionDurationS(live.clock, steady ? null : plan, at),
        zoneSeconds: plan ? zoneSecondsForRun(plan, live.clock, at) : null,
      }
    : undefined;

  const progress = steady
    ? targetS > 0
      ? Math.min(1, active / targetS)
      : 0
    : plan
      ? Math.min(1, planT / plan.totalDurationS)
      : 0;
  const ringFraction = steady
    ? progress
    : pos
      ? pos.elapsedInSegmentS / Math.max(1, pos.segment.durationS)
      : 0;
  const bigClock = steady ? formatClock(active) : formatCountdown(pos?.remainingInSegmentS ?? 0);
  const activity = ACTIVITY_BY_ID[live.type];

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col overflow-y-auto bg-bg pt-safe text-text"
      data-testid="cardio-player"
    >
      {/* Phase colour: a soft wash from the top, the only colour on the screen besides the ring. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[55%] transition-[background] duration-700"
        style={{
          background: `linear-gradient(to bottom, color-mix(in srgb, ${color} 16%, transparent), transparent)`,
        }}
      />
      <div className="relative mx-auto flex w-full max-w-[520px] flex-1 flex-col px-gutter pb-[calc(16px+var(--safe-bottom))]">
        <header className="flex h-14 items-center gap-2">
          <IconButton
            label="Minimise (the timer keeps running)"
            icon={<ChevronDown />}
            round
            href={HUB}
          />
          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-15 font-semibold">{def.name}</p>
            <p className="truncate text-13 text-text-2">{activity.label}</p>
          </div>
          <IconButton
            label={sound ? "Turn cue sounds off" : "Turn cue sounds on"}
            icon={sound ? <Volume2 /> : <VolumeX />}
            round
            aria-pressed={sound}
            onClick={() => {
              soundPreference.set(!sound);
              unlockAudio();
            }}
          />
        </header>

        <main className="flex flex-1 flex-col items-center justify-center gap-5 py-4">
          <p
            className="flex items-center gap-2 label-caps text-text-2"
            aria-live="polite"
            data-testid="segment-label"
          >
            <span aria-hidden className="size-2 rounded-full" style={{ background: color }} />
            {paused && !ended
              ? "Paused"
              : steady
                ? def.targetZone
                  ? `${def.name} · steady`
                  : "Open session"
                : seg
                  ? `${KIND_LABEL[seg.kind]}${seg.round ? ` · ${seg.round} of ${rounds}` : ""}`
                  : ""}
          </p>

          <PhaseRing
            fraction={ringFraction}
            color={color}
            size="min(76vw, 320px)"
            thickness={7}
            dimmed={paused}
          >
            <span
              className={cn(
                "font-mono font-medium leading-none tracking-tight tabular-nums text-[clamp(64px,19vw,96px)]",
                paused && "text-text-2",
              )}
              data-testid="big-clock"
              role="timer"
              aria-label={
                steady ? `Elapsed ${bigClock}` : `${bigClock} left in ${seg?.label ?? "segment"}`
              }
            >
              {bigClock}
            </span>
            <span className="mt-2 text-13 text-text-2">
              {steady ? (targetS > 0 ? `of ${formatClock(targetS)}` : "elapsed") : "left"}
            </span>
          </PhaseRing>

          {range && hr ? (
            <div className="flex flex-col items-center gap-1 text-center">
              <span className="text-22 font-semibold">{zoneText(range)}</span>
              <span className="font-mono text-17 text-text-2" data-testid="hr-range">
                {hr} <span className="text-13">bpm</span>
              </span>
            </div>
          ) : (
            <span className="text-17 text-text-2">Go by feel</span>
          )}
          <p className="max-w-[34ch] text-center text-15 text-text-2">
            {seg?.kind === "recover" || seg?.kind === "warmup" || seg?.kind === "cooldown"
              ? "Easy: keep moving and let your breathing settle."
              : def.feel[0]}
          </p>
        </main>

        <section className="flex flex-col gap-4">
          {!steady && plan ? (
            <div className="flex items-center justify-between gap-3 text-15">
              {rounds > 1 ? (
                <span
                  className="flex items-center gap-1.5"
                  aria-label={`Round ${round} of ${rounds}`}
                  data-testid="rounds"
                >
                  {Array.from({ length: rounds }, (_, i) => (
                    <span
                      key={i}
                      aria-hidden
                      className={cn("h-1.5 w-4 rounded-full", i < round ? "" : "bg-surface-2")}
                      style={
                        i < round ? { background: ZONE_VAR[(def.targetZone ?? 4) - 1] } : undefined
                      }
                    />
                  ))}
                </span>
              ) : (
                <span />
              )}
              <span className="truncate text-text-2" data-testid="next-segment">
                {pos?.next ? (
                  <>
                    Next: {KIND_LABEL[pos.next.kind]}{" "}
                    <span className="font-mono">{formatClock(pos.next.durationS)}</span>
                  </>
                ) : (
                  "Last segment"
                )}
              </span>
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-text transition-[width] duration-300 ease-linear"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
            <div className="flex justify-between font-mono text-13 text-text-2">
              <span>{formatClock(active)}</span>
              <span>
                {steady
                  ? targetS > 0 && active < targetS
                    ? `−${formatClock(targetS - active)}`
                    : ""
                  : `−${formatClock(pos?.remainingTotalS ?? 0)}`}
              </span>
            </div>
          </div>

          <div
            className={cn(
              "grid items-center gap-3",
              steady ? "grid-cols-[1.4fr_1fr]" : "grid-cols-[1fr_1.4fr_1fr]",
            )}
          >
            {steady ? null : (
              <Button
                variant="secondary"
                size="lg"
                className="h-15"
                leadingIcon={<SkipForward />}
                disabled={ended || !pos?.next}
                onClick={() => plan && patch({ clock: skipSegment(live.clock, plan, Date.now()) })}
              >
                Skip
              </Button>
            )}
            <Button
              variant={paused ? "ember" : "primary"}
              size="lg"
              className="h-15"
              leadingIcon={paused ? <Play /> : <Pause />}
              disabled={ended}
              onClick={() => {
                unlockAudio();
                const t = Date.now();
                patch({ clock: paused ? resumeClock(live.clock, t) : pauseClock(live.clock, t) });
              }}
            >
              {paused ? "Resume" : "Pause"}
            </Button>
            <Button
              variant="secondary"
              size="lg"
              className="h-15"
              leadingIcon={<Square />}
              onClick={() => {
                setDismissed(false);
                if (!ended) end(Date.now());
              }}
            >
              {ended ? "Save" : "End"}
            </Button>
          </div>
        </section>
      </div>

      <CardioSessionSheet
        open={sheetOpen}
        onOpenChange={(open) => {
          if (open || live.endedAt === null || !liveCardio.get()) return;
          // Closing the sheet of a session ended early goes back to the paused timer; a finished
          // plan stays finished with a Save button.
          const planDone =
            plan && !steady && planElapsedS(live.clock, live.endedAt) >= plan.totalDurationS;
          if (planDone) setDismissed(true);
          else patch({ endedAt: null });
        }}
        mode="timer"
        initial={draft}
        onSaved={() => {
          liveCardio.set(null);
          router.replace(HUB);
        }}
        onDiscard={() => setConfirmDiscard(true)}
      />
      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        destructive
        title="Discard this session?"
        description="It will not be saved or counted toward your week."
        confirmLabel="Discard"
        onConfirm={() => {
          liveCardio.set(null);
          router.replace(HUB);
        }}
      />
    </div>
  );
}
